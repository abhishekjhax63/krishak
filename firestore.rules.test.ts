import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync('firestore.rules', 'utf8');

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
