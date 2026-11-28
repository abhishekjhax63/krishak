import { jsPDF } from 'jspdf';
import type { FarmRecord } from './demoData';
import type { LiveWeatherData } from './weatherService';
import type { RiskAssessmentResult } from '../utils/riskEngine';
import type { FinancialScenarioOutput } from '../utils/financialSimulator';

export interface FarmReportPayload {
  farm: FarmRecord;
  weather: LiveWeatherData | null;
  risk: RiskAssessmentResult | null;
  financial: FinancialScenarioOutput | null;
  topSowingRecommendation?: string | null;
  language: 'en' | 'hi';
}

export function exportBilingualFarmReportPdf(payload: FarmReportPayload): void {
  const { farm, weather, risk, financial, language } = payload;
  const generatedAt = new Date().toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN');

  if (language === 'hi') {
    // Render Hindi Devanagari report onto a high-DPI HTML5 canvas and embed in PDF
    // so Devanagari glyphs always render crisply across all PDF viewers.
    const canvas = document.createElement('canvas');
    canvas.width = 1240;
    canvas.height = 1754;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f5f7f2';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#103c2d';
      ctx.fillRect(0, 0, canvas.width, 190);

      ctx.fillStyle = '#c7f17b';
      ctx.font = 'bold 46px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
      ctx.fillText('KRISHAK — कृषक कृषि रिपोर्ट', 64, 86);

      ctx.fillStyle = '#f5f7f2';
      ctx.font = '24px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`एक मंच, हर किसान, हर खेत · तैयार समय: ${generatedAt}`, 64, 140);

      let y = 260;
      const writeHeading = (text: string) => {
        ctx.fillStyle = '#103c2d';
        ctx.font = 'bold 30px "Noto Sans Devanagari", sans-serif';
        ctx.fillText(text, 64, y);
        y += 14;
        ctx.strokeStyle = '#16834a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(64, y);
        ctx.lineTo(1176, y);
        ctx.stroke();
        y += 38;
      };

      const writeLine = (text: string) => {
        ctx.fillStyle = '#111a15';
        ctx.font = '23px "Noto Sans Devanagari", sans-serif';
        ctx.fillText(text, 64, y);
        y += 38;
      };

      writeHeading('1. खेत और किसान विवरण');
      writeLine(`खेत का नाम: ${farm.farmName} (${farm.isDemo ? 'डेमो सिंथेटिक डेटा' : 'पंजीकृत खेत'})`);
      writeLine(`किसान: ${farm.farmerName} · स्थान: ${farm.village}${farm.tehsil ? ` (${farm.tehsil})` : ''}, ${farm.district}, ${farm.state}`);
      if (farm.khataNumber || farm.khesraNumber || farm.soilType) {
        writeLine(`ख़ाता संख्या: ${farm.khataNumber || '-'} · खेसरा संख्या: ${farm.khesraNumber || '-'} · मिट्टी: ${farm.soilType || 'जलोढ़ दोमट'}`);
      }
      writeLine(`फसल: ${farm.cropType} (${farm.cropStage}) · क्षेत्रफल: ${farm.areaHectares} हेक्टेयर`);
      if (payload.topSowingRecommendation) {
        writeLine(`सर्वोत्तम बुवाई सलाह: ${payload.topSowingRecommendation}`);
      }
      writeLine(`सिंचाई: ${farm.irrigationMethod} · जल निकासी: ${farm.drainageCondition}`);
      writeLine(`निर्देशांक: ${farm.centerLat.toFixed(4)}, ${farm.centerLng.toFixed(4)}`);
      y += 22;

      writeHeading('2. मौसम स्नैपशॉट (Open-Meteo)');
      if (weather) {
        writeLine(`स्रोत: ${weather.provider} (${weather.isStaleCache ? 'कैश किया गया' : 'लाइव'}) · समय: ${new Date(weather.fetchedAt).toLocaleString('hi-IN')}`);
        writeLine(`तापमान: ${weather.currentTempC}°C · आर्द्रता: ${weather.humidityPct}% · वर्षा: ${weather.rainfallMm} मिमी · हवा: ${weather.windKmh} किमी/घंटा`);
      } else {
        writeLine('मौसम डेटा उपलब्ध नहीं है।');
      }
      y += 22;

      writeHeading('3. फसल जोखिम शील्ड (नियम-आधारित अनुमानित सूचकांक)');
      if (risk) {
        writeLine(`जोखिम सूचकांक: ${risk.riskIndex}/100 (${risk.riskCategory}) · नियम संस्करण: ${risk.ruleVersion}`);
        risk.explanationsHi.slice(0, 3).forEach((exp) => writeLine(`• ${exp.slice(0, 82)}`));
        risk.recommendationsHi.slice(0, 3).forEach((rec) => writeLine(`सुझाव: ${rec.slice(0, 80)}`));
      } else {
        writeLine('जोखिम आकलन उपलब्ध नहीं है।');
      }
      y += 22;

      writeHeading('4. वित्तीय परिदृश्य गणना (काल्पनिक सिमुलेशन)');
      if (financial) {
        writeLine(`कुल अनुमानित फसल मूल्य: ₹${financial.grossCropValue.toLocaleString('en-IN')}`);
        writeLine(`बिना उपाय संभावित नुकसान: ₹${financial.baselineScenarioLoss.toLocaleString('en-IN')}`);
        writeLine(`बचाया गया संभावित नुकसान: ₹${financial.potentialAvoidedLoss.toLocaleString('en-IN')} · शुद्ध लाभ: ₹${financial.potentialNetBenefit.toLocaleString('en-IN')}`);
      }

      y += 30;
      ctx.fillStyle = '#4B5563';
      ctx.font = '20px "Noto Sans Devanagari", sans-serif';
      ctx.fillText('अस्वीकरण: जोखिम सूचकांक नियम-आधारित अनुमान है और वित्तीय आंकड़े काल्पनिक परिदृश्य हैं।', 64, y);

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      doc.addImage(imgData, 'JPEG', 0, 0, 595.28, 841.89);
      doc.save(`KRISHAK_Report_HI_${farm.village.replace(/\s+/g, '_')}.pdf`);
      return;
    }
  }

  // English structured PDF report
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFillColor(28,43,33);
  doc.rect(0, 0, 595, 92, 'F');
  doc.setTextColor(217,230,195);
  doc.setFontSize(22);
  doc.text('KRISHAK — Agricultural Intelligence Report', 40, 44);
  doc.setTextColor(250,250,247);
  doc.setFontSize(10);
  doc.text(`One Platform. Every Farmer. Every Field.  |  Generated: ${generatedAt}`, 40, 68);

  let y = 124;
  const addSection = (title: string) => {
    doc.setTextColor(28,43,33);
    doc.setFontSize(13);
    doc.text(title, 40, y);
    y += 6;
    doc.setDrawColor(58,107,79);
    doc.line(40, y, 555, y);
    y += 18;
    doc.setTextColor(42,42,34);
    doc.setFontSize(10);
  };

  const addLine = (line: string) => {
    const wrapped = doc.splitTextToSize(line, 510);
    doc.text(wrapped, 40, y);
    y += wrapped.length * 14 + 4;
  };

  addSection('1. Farm Profile & Location');
  addLine(`Farm Name: ${farm.farmName} (${farm.isDemo ? 'SYNTHETIC DEMO DATA' : 'Registered Plot'})`);
  addLine(`Farmer: ${farm.farmerName} | Location: ${farm.village}${farm.tehsil ? ` (${farm.tehsil})` : ''}, ${farm.district}, ${farm.state}`);
  if (farm.khataNumber || farm.khesraNumber || farm.soilType) {
    addLine(`Khata No.: ${farm.khataNumber || '-'} | Khesra / Plot No.: ${farm.khesraNumber || '-'} | Soil: ${farm.soilType || 'Alluvial Loam'}`);
  }
  addLine(`Crop: ${farm.cropType} | Stage: ${farm.cropStage} | Area: ${farm.areaHectares} ha`);
  if (payload.topSowingRecommendation) {
    addLine(`Top Sowing Recommendation: ${payload.topSowingRecommendation}`);
  }
  addLine(`Irrigation: ${farm.irrigationMethod} | Drainage: ${farm.drainageCondition}`);
  addLine(`Coordinates: ${farm.centerLat.toFixed(4)}, ${farm.centerLng.toFixed(4)}`);
  y += 8;

  addSection('2. Weather Snapshot');
  if (weather) {
    addLine(`Source: ${weather.provider} (${weather.isStaleCache ? 'Cached Snapshot' : 'Live'}) | Timestamp: ${weather.fetchedAt}`);
    addLine(`Temp: ${weather.currentTempC}°C | Humidity: ${weather.humidityPct}% | Precip: ${weather.rainfallMm} mm | Wind: ${weather.windKmh} km/h`);
  } else {
    addLine('Live weather data unavailable at report generation time.');
  }
  y += 8;

  addSection('3. Deterministic Risk Shield Assessment');
  if (risk) {
    addLine(`Heuristic Risk Index: ${risk.riskIndex}/100 (${risk.riskCategory}) | Rule Version: ${risk.ruleVersion}`);
    risk.explanationsEn.forEach((e) => addLine(`• ${e}`));
    risk.recommendationsEn.forEach((r) => addLine(`Action: ${r}`));
    addLine(`Limitation: ${risk.disclaimerEn}`);
  } else {
    addLine('Risk evaluation pending weather data.');
  }
  y += 8;

  addSection('4. Hypothetical Financial What-If Scenario');
  if (financial) {
    addLine(`Gross Crop Value: INR ${financial.grossCropValue.toLocaleString('en-IN')}`);
    addLine(`Baseline Scenario Loss: INR ${financial.baselineScenarioLoss.toLocaleString('en-IN')}`);
    addLine(`Post-Intervention Loss: INR ${financial.postInterventionScenarioLoss.toLocaleString('en-IN')}`);
    addLine(`Potential Avoided Loss: INR ${financial.potentialAvoidedLoss.toLocaleString('en-IN')} | Net Benefit: INR ${financial.potentialNetBenefit.toLocaleString('en-IN')}`);
    addLine('Disclaimer: Hypothetical user-parameterized scenario only, not a guaranteed forecast.');
  }

  doc.save(`KRISHAK_Report_EN_${farm.village.replace(/\s+/g, '_')}.pdf`);
}
