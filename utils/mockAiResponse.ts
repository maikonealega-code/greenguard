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
  } else if (imageLower.includes('clean') && (imageLower.includes('pet') || imageLower.includes('plastic'))) {
    itemTitle = "Clean PET Bottles";
    category = "Recycle";
    confidence = "High";
    safetyStatus = "Clean Recyclables";
    detectedItems = ["PET bottle", "Plastic container"];
    summary = "The image shows clean, segregated PET bottles and plastic containers ready for recycling. These materials have high recovery value and should be placed in recycling bins.";
    disposalTip = "Place clean, segregated recyclables in designated recycling bins or bring to nearest Materials Recovery Facility.";
    severity = "safe";
  } else if (imageLower.includes('industrial') || imageLower.includes('sludge') || imageLower.includes('chemical')) {
    itemTitle = "Industrial Sludge Waste";
    category = "Special";
    confidence = "High";
    safetyStatus = "Special Handling Required";
    detectedItems = ["Industrial sludge", "Chemical container"];
    summary = "The image shows industrial or chemical waste that requires specialized handling and licensed disposal. This type of waste is regulated and must not enter the regular waste stream.";
    safetyWarning = "Special waste includes industrial, chemical, or regulated materials that require licensed handling and disposal. Contact MENRO Buug for proper collection procedures.";
    disposalTip = "Contact MENRO Buug immediately for licensed special waste collection. Do not mix with regular waste.";
    severity = "danger";
  } else if (imageLower.includes('mixed') || imageLower.includes('unsorted')) {
    itemTitle = "Residual Waste with Diversion Potential";
    category = "ResidualPotential";
    confidence = "Medium";
    safetyStatus = "Diversion Potential";
    detectedItems = ["Mixed materials", "Partially recoverable items"];
    summary = "The image shows waste with potential for diversion or recycling if properly segregated. Contaminated recyclables and partially recoverable materials can be processed at MRFs to reduce landfill waste.";
    safetyWarning = "This waste has potential for diversion or recycling if properly segregated. Consider separating recyclable components before disposal to reduce landfill waste.";
    disposalTip = "Separate recyclable components and bring to nearest MRF or recycling center. Coordinate with MENRO Buug for collection.";
    severity = "caution";
  } else if (imageLower.includes('landfill') || imageLower.includes('final') || imageLower.includes('disposal')) {
    itemTitle = "Residual Waste for Final Disposal";
    category = "ResidualDisposal";
    confidence = "High";
    safetyStatus = "Final Disposal Waste";
    detectedItems = ["Non-recoverable waste", "Landfill-bound materials"];
    summary = "The image shows waste remaining after maximum diversion efforts, destined for final disposal in a sanitary landfill. No further material recovery is possible from this waste stream.";
    disposalTip = "Dispose in designated sanitary landfill. No further recovery possible. Coordinate with MENRO Buug for proper haul.";
    severity = "safe";
  } else if (imageLower.includes('metal') || imageLower.includes('non-bio') || imageLower.includes('nonbiodegradable')) {
    itemTitle = "Non-Biodegradable Waste";
    category = "NonBiodegradable";
    confidence = "High";
    safetyStatus = "Non-Biodegradable Waste";
    detectedItems = ["Metal scrap", "Plastic packaging", "Glass fragments"];
    summary = "The image shows non-biodegradable waste including metals, plastics, and glass that do not decompose naturally. These materials persist in the environment and should be prioritized for recycling.";
    safetyWarning = "Non-biodegradable materials (plastics, metals, glass) do not decompose naturally. Prioritize recycling and proper segregation to minimize environmental impact.";
    disposalTip = "Segregate plastics, metals, and glass for recycling. Clean containers before placing in recycling bins.";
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