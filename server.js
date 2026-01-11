import express from 'express';
import cors from 'cors';
import sharp from 'sharp';
import { classifyFromEvidence, computeRarity, DOCTRINES } from './doctrines.js';
import { calculateSurvivabilityFromEvidence } from './survivability.js';
import { getEraBucket, computeOverallConfidence } from './evidence.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

if (!OPENAI_API_KEY) {
  console.warn('[STARTUP] WARNING: OPENAI_API_KEY not set');
}

async function compressImage(base64Data) {
  try {
    const base64Clean = base64Data.replace(/^data:image\/\w+;base64,/, '');
    const inputBuffer = Buffer.from(base64Clean, 'base64');
    
    const originalSize = inputBuffer.length;
    console.log(`[IMAGE] Input size: ${Math.round(originalSize / 1024)}KB`);
    
    const outputBuffer = await sharp(inputBuffer)
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 70, mozjpeg: true })
      .toBuffer();
    
    const newSize = outputBuffer.length;
    console.log(`[IMAGE] Output size: ${Math.round(newSize / 1024)}KB (${Math.round((1 - newSize/originalSize) * 100)}% reduction)`);
    
    return outputBuffer.toString('base64');
  } catch (error) {
    console.error('[IMAGE] Compression failed:', error.message);
    return base64Data.replace(/^data:image\/\w+;base64,/, '');
  }
}

async function callOpenAI(requestBody) {
  if (!OPENAI_API_KEY) {
    return { success: false, error: 'OpenAI API key not configured' };
  }
  
  try {
    console.log('[FETCH] Making request to api.openai.com');
    
    const response = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify(requestBody),
    });
    
    const responseData = await response.json();
    
    if (!response.ok) {
      const errorMsg = responseData?.error?.message || `HTTP ${response.status}`;
      console.error('[FETCH] API error:', response.status, errorMsg);
      return { success: false, error: errorMsg };
    }
    
    console.log('[FETCH] Success');
    return { success: true, data: responseData };
    
  } catch (error) {
    console.error('[FETCH] Network error:', error.message);
    return { success: false, error: error.message || 'Network error' };
  }
}

const EVIDENCE_EXTRACTION_PROMPT = `You are analyzing a vehicle for a post-apocalyptic survival assessment system.

Extract structured EVIDENCE about the vehicle. Do NOT choose a doctrine or score - those are calculated deterministically from evidence.

IMPORTANT: 
- ALWAYS try to identify the vehicle make and model from the image. Most vehicles are identifiable.
- For config_flags, only populate fields where you have HIGH CONFIDENCE (>=0.70). Use null for uncertain flags.

Return JSON:
{
  "make": "<vehicle make or null>",
  "model": "<vehicle model or null>",
  "year": <year or null>,
  
  "structural": {
    "body_class": "<sedan | hatchback | wagon | coupe | pickup | SUV | van | sports_car | other | unknown>",
    "drivetrain": "<FWD | RWD | AWD | 4WD | unknown>",
    "fuel_type": "<gasoline | diesel | hybrid | electric | unknown>",
    "transmission": "<manual | automatic | cvt | unknown>",
    "confidence": <0.0-1.0>
  },
  
  "levels": {
    "complexity_level": "<low | med | high>",
    "stealth_level": "<low | med | high>",
    "presence_level": "<low | med | high>",
    "autonomy_level": "<low | med | high>",
    "mobility_level": "<low | med | high>"
  },
  
  "config_flags": {
    "has_true_4wd": <true | false | null>,
    "has_manual_transmission": <true | false | null>,
    "has_diesel_engine": <true | false | null>,
    "heavily_modified": <true | false | null>,
    "is_fleet_workhorse": <true | false | null>,
    "has_known_reliability": <true | false | null>,
    "is_luxury": <true | false | null>,
    "has_turbo_supercharger": <true | false | null>,
    "requires_premium_fuel": <true | false | null>,
    "has_high_parts_availability": <true | false | null>
  },
  
  "condition": {
    "state": "<wrecked | beaten | average | clean | exceptional>",
    "confidence": <0.0-1.0>,
    "cues": "<short string: rust, dents, wear, or empty if none visible>"
  },
  
  "visual_cues": "<key visual features in short string>",
  "flavor_text": "<one evocative sentence in post-apocalyptic voice>",
  
  "diagnostics": {
    "strengths": ["<strength 1>", "<strength 2>"],
    "weaknesses": ["<weakness 1>", "<weakness 2>"],
    "threats": ["<threat scenario>"]
  }
}

Be ruthless and realistic about wasteland survival potential.`;

app.get('/health', (req, res) => {
  res.json({ status: 'ok', hasApiKey: !!OPENAI_API_KEY });
});

app.get('/api/assessments', (req, res) => {
  res.json([]);
});

app.get('/api/assessments/:id', (req, res) => {
  res.status(404).json({ error: 'Assessment history not available on external API' });
});

app.post('/api/assess', async (req, res) => {
  try {
    const { make, model, year, imageBase64, sourceType } = req.body;
    
    console.log(`[ASSESS] Request received | hasImage=${!!imageBase64} | sourceType=${sourceType}`);

    if (!sourceType) {
      return res.status(400).json({ error: "Source type is required" });
    }
    
    if (sourceType === 'MANUAL' && (!make || !model)) {
      return res.status(400).json({ error: "Make and model are required for manual entry" });
    }
    
    if (sourceType === 'OPTICS' && !imageBase64) {
      return res.status(400).json({ error: "Image is required for visual analysis" });
    }

    let aiResponse;
    
    if (sourceType === 'OPTICS' && imageBase64) {
      const compressedImage = await compressImage(imageBase64);
      
      const result = await callOpenAI({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: EVIDENCE_EXTRACTION_PROMPT + "\n\nAnalyze this vehicle image:" },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${compressedImage}`, detail: "low" } }
            ]
          }
        ],
        response_format: { type: "json_object" },
        max_tokens: 1000,
      });

      if (!result.success) {
        console.log(`[ASSESS] Vision API failed:`, result.error);
        return res.status(503).json({ 
          error: "vision_unavailable", 
          message: "We couldn't identify the vehicle from the photo. Please try again or enter manually.",
          fallbackToManual: true,
        });
      }

      aiResponse = JSON.parse(result.data.choices[0]?.message?.content || "{}");
      console.log(`[ASSESS] AI detected: make=${aiResponse.make} model=${aiResponse.model}`);
    } else {
      const result = await callOpenAI({
        model: "gpt-4o-mini",
        messages: [
          { role: "user", content: EVIDENCE_EXTRACTION_PROMPT + `\n\nAnalyze a ${year || ''} ${make} ${model}:` }
        ],
        response_format: { type: "json_object" },
        max_tokens: 1000,
      });

      if (!result.success) {
        return res.status(503).json({ 
          error: "ai_unavailable", 
          message: "AI service is temporarily unavailable. Please try again.",
        });
      }

      aiResponse = JSON.parse(result.data.choices[0]?.message?.content || "{}");
    }

    const structural = aiResponse.structural || {};
    const levels = aiResponse.levels || {};
    const configFlags = aiResponse.config_flags || {};
    const conditionData = aiResponse.condition || {};
    
    const detectedYear = aiResponse.year || year || null;
    
    const evidence = {
      make: aiResponse.make || (make && make.trim()) || null,
      model: aiResponse.model || (model && model.trim()) || null,
      year: detectedYear,
      
      body_class: structural.body_class || 'unknown',
      era_bucket: getEraBucket(detectedYear),
      drivetrain: structural.drivetrain || 'unknown',
      fuel_type: structural.fuel_type || 'unknown',
      transmission: structural.transmission || 'unknown',
      
      complexity_level: levels.complexity_level || 'med',
      stealth_level: levels.stealth_level || 'med',
      presence_level: levels.presence_level || 'med',
      autonomy_level: levels.autonomy_level || 'med',
      mobility_level: levels.mobility_level || 'med',
      
      config_flags: {
        has_true_4wd: configFlags.has_true_4wd ?? null,
        has_manual_transmission: configFlags.has_manual_transmission ?? null,
        has_diesel_engine: configFlags.has_diesel_engine ?? null,
        heavily_modified: configFlags.heavily_modified ?? null,
        is_fleet_workhorse: configFlags.is_fleet_workhorse ?? null,
        has_known_reliability: configFlags.has_known_reliability ?? null,
        is_luxury: configFlags.is_luxury ?? null,
        has_turbo_supercharger: configFlags.has_turbo_supercharger ?? null,
        requires_premium_fuel: configFlags.requires_premium_fuel ?? null,
        has_high_parts_availability: configFlags.has_high_parts_availability ?? null,
      },
      
      condition: {
        state: conditionData.state || 'average',
        source: 'ai',
        confidence: conditionData.confidence || 0.5,
        cues: conditionData.cues || '',
      },
      
      visual_cues: aiResponse.visual_cues || '',
      flavor_text: aiResponse.flavor_text || '',
      
      confidence: {
        overall: 0.5,
        structural: typeof structural.confidence === 'number' ? structural.confidence : 0.5,
        config: Object.values(configFlags).filter(v => v !== null).length >= 5 ? 0.85 : 
                Object.values(configFlags).filter(v => v !== null).length >= 3 ? 0.7 :
                Object.values(configFlags).filter(v => v !== null).length >= 1 ? 0.55 : 0.4,
        condition: typeof conditionData.confidence === 'number' ? conditionData.confidence : 0.5,
      },
      
      sources: {
        structural_source: sourceType === 'OPTICS' ? 'ai' : 'mixed',
        config_source: 'ai',
        condition_source: 'ai',
      },
    };
    
    evidence.confidence.overall = computeOverallConfidence(evidence.confidence);

    const classification = classifyFromEvidence(evidence);
    const scoreBreakdown = calculateSurvivabilityFromEvidence(evidence);
    const rarityResult = computeRarity(evidence, scoreBreakdown.total, classification.doctrine);

    const finalMake = make || evidence.make || 'UNKNOWN';
    const finalModel = model || evidence.model || 'CHASSIS';
    const finalYear = year || evidence.year || null;

    res.json({
      id: Date.now(),
      make: finalMake,
      model: finalModel,
      year: finalYear,
      baseScore: scoreBreakdown.total,
      scoreTier: scoreBreakdown.tier,
      scoreBreakdown: {
        mechanical: scoreBreakdown.mechanical.final,
        repair: scoreBreakdown.repair.final,
        mobility: scoreBreakdown.mobility.final,
        autonomy: scoreBreakdown.autonomy.final,
      },
      scoreDetails: scoreBreakdown,
      doctrine: classification.doctrine,
      creed: classification.creed,
      doctrineConfidence: classification.doctrineConfidence,
      rarity: rarityResult.rarity_tier,
      rarityPoints: rarityResult.rarity_points,
      rarityReasons: rarityResult.rarity_reasons,
      diagnostics: aiResponse.diagnostics,
      axisScores: classification.axisScores,
      axisLeans: classification.axisLeans,
      tieBreaker: classification.tieBreaker,
      tieBreakReason: classification.tieBreakReason,
      flavorText: evidence.flavor_text,
      evidence: {
        config_flags: evidence.config_flags,
        condition: evidence.condition,
        confidence: evidence.confidence,
        sources: evidence.sources,
      },
    });
  } catch (error) {
    console.error("Error in vehicle assessment:", error);
    res.status(500).json({ error: "Assessment failed", details: error.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[SERVER] Wasteland Wheels API running on port ${PORT}`);
});
