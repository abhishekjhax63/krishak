import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));
const firebaseConfig = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));
const appContent = fs.readFileSync('src/App.tsx', 'utf8');

test('firestore.rules includes default-deny safety net and rules_version 2', () => {
  assert.ok(rulesContent.includes("rules_version = '2';"));
  assert.ok(rulesContent.includes('match /{document=**} {\n      allow read, write: if false;\n    }'));
});

test('firestore.rules covers all 18 blueprint collections and blocks self-admin escalation', () => {
  const expectedCollections = [
    'users', 'admins', 'farms', 'farmBoundaries', 'cropObservations',
    'cropScreenings', 'weatherSnapshots', 'riskReports', 'financialScenarios',
    'districtScenarios', 'villages', 'resourceInventories', 'resourceAllocations',
    'alerts', 'actionLogs', 'voiceCommandLogs', 'satelliteObservations', 'expertReviews'
  ];
  for (const col of expectedCollections) {
    assert.ok(rulesContent.includes(`match /${col}/`), `Missing match block for ${col}`);
  }
  assert.ok(rulesContent.includes("incoming().role == 'FARMER' || isAdmin()"));
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
});

test('farm rules and blueprint accept the current bounded land metadata writes', () => {
  const farmFields = [
    'boundarySource',
    'verificationStatus',
    'gpsAccuracyM',
    'perimeterM',
    'landNotes',
    'monitoringEnabled',
  ];
  const farmSchema = blueprint.entities.Farm.properties;
  const boundarySchema = blueprint.entities.FarmBoundary.properties;
  const farmRuleStart = rulesContent.indexOf('function isValidFarm(data)');
  const boundaryRuleStart = rulesContent.indexOf('function isValidFarmBoundary(data)');
  const farmRule = rulesContent.slice(farmRuleStart, boundaryRuleStart);
  const farmAllowedFields =
    farmRule.match(/data\.keys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/)?.[1] ?? '';

  for (const field of farmFields) {
    assert.ok(farmAllowedFields.includes(`'${field}'`), `Farm rules do not allow ${field}`);
    assert.ok(farmSchema[field], `Farm blueprint does not describe ${field}`);
    assert.ok(appContent.includes(`${field}:`), `The farm write payload no longer contains ${field}`);
  }

  assert.ok(boundarySchema.boundarySource && boundarySchema.verificationStatus);
  assert.ok(boundarySchema.gpsAccuracyM && boundarySchema.perimeterM);
  assert.ok(rulesContent.includes("incoming().ownerId == existing().ownerId"));
  assert.ok(rulesContent.includes('ownsFarm(incoming().farmId)'));
  assert.ok(rulesContent.includes('data.points.size() <= 100'));
  assert.ok(rulesContent.includes('data.landNotes, 400'));
  assert.ok(rulesContent.includes("'perimeterM', 'landNotes', 'monitoringEnabled', 'updatedAt'"));
});

test('boundary provenance stays constrained and GPS accuracy may be absent', () => {
  assert.ok(rulesContent.includes("'MANUAL_DRAWN', 'GPS_RECORDED', 'IMPORTED_GEOMETRY'"));
  assert.ok(rulesContent.includes("'UNVERIFIED', 'USER_CONFIRMED'"));
  assert.ok(rulesContent.includes('data.gpsAccuracyM == null'));
  assert.ok(rulesContent.includes('data.gpsAccuracyM <= 1000'));
});

test('owner, alert, and review protections remain restrictive', () => {
  assert.ok(rulesContent.includes("incoming().role == 'FARMER' || isAdmin()"));
  assert.ok(rulesContent.includes('incoming().role == existing().role'));
  assert.ok(rulesContent.includes('incoming().ownerId == request.auth.uid'));
  assert.ok(rulesContent.includes("incoming().diff(existing()).affectedKeys().hasOnly(['isRead'])"));
  assert.ok(rulesContent.includes("existing().status != 'REVIEWED'"));
});

test('firestore.rules covers Phase 15 smart-alert + monitoring collections', () => {
  const phase15Collections = [
    'notifications',
    'notification_preferences',
    'notification_deliveries',
    'risk_history',
  ];
  for (const col of phase15Collections) {
    assert.ok(rulesContent.includes(`match /${col}/`), `Missing match block for ${col}`);
  }
  assert.ok(rulesContent.includes('isValidNotification('));
  assert.ok(rulesContent.includes('isValidRiskHistory('));
  assert.ok(rulesContent.includes('isValidLandAlertPreferences('));
});

test('Firebase web configuration remains present and wired to the active app', () => {
  for (const key of ['projectId', 'appId', 'apiKey', 'authDomain', 'firestoreDatabaseId']) {
    assert.equal(typeof firebaseConfig[key], 'string', `Firebase config is missing ${key}`);
    assert.ok(firebaseConfig[key].length > 0, `Firebase config ${key} is empty`);
  }
  assert.ok(
    fs.readFileSync('src/services/firebase.ts', 'utf8').includes(
      "import firebaseConfig from '../../firebase-applet-config.json'",
    ),
  );
});
