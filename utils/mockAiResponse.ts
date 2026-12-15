import { WasteScanResult, ScanWasteCategory } from './wasteScanner';

/**
 * Mock AI response for testing when Groq API key is not available.
 * Simulates waste classification for GreenGuard Buug municipality.
 */

export const getMockAiResponse = (imageData: string): WasteScanResult => {
  // Simulate different waste categories based on image content hints
  const imageLower = imageData.toLowerCase();

  let itemTitle = "General Waste";
  let category: ScanWasteCategory = "General";
  let confidence: 'High' | 'Medium' | 'Low' = "High";
  let safetyStatus = "Safe to Handle";
  let detectedItems: string[] = [];
  let summary = "Waste analysis completed successfully.";
  let safetyWarning: string | null = null;
  let disposalTip = "Follow local disposal guidelines.";
  let severity: 'safe' | 'caution' | 'danger' = 'safe';

  // Simple pattern matching to vary mock responses
  if (imageLower.includes('plastic') && imageLower.includes('bottle')) {
    itemTitle = "Mixed Plastic Waste";
    category = "Mixed";
    detectedItems = ["Plastic bottle", "Container"];
    summary = "The image shows mixed plastic waste including bottles and containers that should be sorted separately from organic waste.";
    disposalTip = "Rinse containers before recycling and store in designated plastic collection areas.";
  } else if (imageLower.includes('glass') && imageLower.includes('broken')) {
    itemTitle = "Broken Glass Waste";
    category = "Hazardous";
    confidence = "Medium";
    safetyStatus = "Sharp Hazard";
    detectedItems = ["Broken glass", " shards"];
    summary = "The image shows broken glass that poses cutting hazards and requires careful handling.";
    safetyWarning = "Wear gloves and use sturdy containers to prevent injuries. Avoid touching broken glass bare-handed.";
    disposalTip = "Wrap broken glass securely in cardboard or thick material before disposal.";
    severity = "caution";
  } else if (imageLower.includes('medicine') || imageLower.includes('pill')) {
    itemTitle = "Medical Waste";
    category = "Clinical";
    confidence = "High";
    safetyStatus = "Biohazard Risk";
    detectedItems = ["Expired medicine", "Pill bottle"];
    summary = "The image shows medical/pharmaceutical waste including expired medications that require special handling.";
    safetyWarning = "Medical waste can harm children, animals, and sanitation workers. Keep sealed away from regular household bins.";
    disposalTip = "Return unused medications to pharmacy drop-off points or proper medical waste collection programs.";
    severity = "danger";
  } else if (imageLower.includes('electronic') || imageLower.includes('e-waste')) {
    itemTitle = "Electronic Waste";
    category = "Hazardous";
    confidence = "Medium";
    safetyStatus = "Toxic Hazard";
    detectedItems = ["Electronic device", "Battery"];
    summary = "The image shows electronic waste including devices and batteries that contain hazardous components.";
    safetyWarning = "Electronic waste contains toxic materials and heavy metals. Do not dispose in regular trash.";
    disposalTip = "Take e-waste to designated electronic recycling centers or municipal hazardous waste collection.";
    severity = "caution";
  }

  return {
    itemTitle,
    category,
    confidence,
    safetyStatus,
    detectedItems,
    summary,
    safetyWarning,
    disposalTip,
    severity
  };
}