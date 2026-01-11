import { eraBucketToLegacy, bodyClassToLegacy } from './evidence.js';

export const DOCTRINES = {
  "THE COURIER": "Survives through anonymity, repetition, and mechanical forgiveness.",
  "THE GHOST": "Exists everywhere, leaves no impression, rarely remembered long enough to be taken.",
  "THE DRIFTER": "Light, mobile, never committed to staying where failure might find it.",
  "THE MULE": "Unremarkable by design, relied upon because it always shows up.",
  "THE RUNNER": "Lives by speed and timing, avoiding damage rather than enduring it.",
  "THE SCOUT": "Trades comfort for access, reaching places others cannot or will not.",
  "THE NOMAD": "Built to relocate continuously, carrying just enough to remain independent.",
  "THE INTERCEPTOR": "Designed for pursuit and escape, effective until precision becomes a liability.",
  "THE BASTION": "Endures through mass, redundancy, and refusal to yield.",
  "THE HAULER": "Carries more than itself and survives because others depend on it.",
  "THE BRUISER": "Survives through intimidation, durability, and willingness to absorb damage.",
  "THE WAR MACHINE": "Optimized for dominance, effective until maintenance becomes impossible.",
  "THE IDOL": "Valued for appearance and status, targeted for the same reasons.",
  "THE RELIC": "Powerful and rare, preserved carefully because replacement is not an option.",
  "THE GAMBLER": "Capable of exceptional performance, unreliable enough to end itself.",
  "THE LIABILITY": "Consumes resources faster than it justifies its existence.",
};

const LEVEL_TO_SCORE = { 'low': -2, 'med': 0, 'high': 2 };
const ERA_SIMPLICITY_BONUS = { '80s': 2, '90s': 1, '00s': 0, '10s': -1, '20s': -2 };
const ERA_AUTONOMY_BONUS = { '80s': 1, '90s': 1, '00s': 0, '10s': -1, '20s': -1 };
const BODY_MOBILITY_MODIFIER = { 'sports_car': 2, 'coupe': 1, 'hatchback': 1, 'sedan': 0, 'wagon': 0, 'SUV': -2, 'pickup': -3, 'van': -2, 'other': 0 };
const BODY_PRESENCE_MODIFIER = { 'pickup': 1, 'SUV': 1, 'van': 0, 'wagon': -1, 'sedan': -1, 'hatchback': -1, 'coupe': 0, 'sports_car': 1, 'other': 0 };
const DRIVETRAIN_AUTONOMY_MODIFIER = { 'AWD': 1, '4WD': 2, 'RWD': 0, 'FWD': 0, 'unknown': 0 };
const CONDITION_MODIFIER = { 'pristine': 0, 'used': 0, 'beaten': -1, 'wrecked': -2 };

const DOCTRINE_LOOKUP = {
  'TTTT': 'THE RUNNER', 'TTTF': 'THE DRIFTER', 'TTFT': 'THE INTERCEPTOR', 'TTFF': 'THE GAMBLER',
  'TFTT': 'THE SCOUT', 'TFTF': 'THE NOMAD', 'TFFT': 'THE IDOL', 'TFFF': 'THE LIABILITY',
  'FTTT': 'THE GHOST', 'FTTF': 'THE COURIER', 'FTFT': 'THE MULE', 'FTFF': 'THE RELIC',
  'FFTT': 'THE BASTION', 'FFTF': 'THE HAULER', 'FFFT': 'THE BRUISER', 'FFFF': 'THE WAR MACHINE',
};

function conditionStateToLegacy(state) {
  switch (state) {
    case 'exceptional': return 'pristine';
    case 'clean': return 'pristine';
    case 'average': return 'used';
    case 'beaten': return 'beaten';
    case 'wrecked': return 'wrecked';
    default: return 'used';
  }
}

function evidenceToAttributes(evidence) {
  return {
    body_class: bodyClassToLegacy(evidence.body_class),
    era_bucket: eraBucketToLegacy(evidence.era_bucket),
    drivetrain_guess: evidence.drivetrain,
    complexity_level: evidence.complexity_level,
    stealth_level: evidence.stealth_level,
    presence_level: evidence.presence_level,
    autonomy_level: evidence.autonomy_level,
    mobility_level: evidence.mobility_level,
    condition: conditionStateToLegacy(evidence.condition.state),
    confidence: evidence.confidence.overall,
    visual_cues: evidence.visual_cues,
    flavor_text: evidence.flavor_text,
    detectedMake: evidence.make || undefined,
    detectedModel: evidence.model || undefined,
    detectedYear: evidence.year,
  };
}

function calculateAxisScores(attrs) {
  const mobility_endurance = 
    LEVEL_TO_SCORE[attrs.mobility_level] + 
    BODY_MOBILITY_MODIFIER[attrs.body_class] +
    CONDITION_MODIFIER[attrs.condition];

  const complexity_simplicity = 
    LEVEL_TO_SCORE[attrs.complexity_level] + 
    ERA_SIMPLICITY_BONUS[attrs.era_bucket] * -1;

  const stealth_presence = 
    LEVEL_TO_SCORE[attrs.presence_level] * -1 +
    LEVEL_TO_SCORE[attrs.stealth_level] +
    BODY_PRESENCE_MODIFIER[attrs.body_class] * -1;

  const dependency_autonomy = 
    LEVEL_TO_SCORE[attrs.autonomy_level] * -1 +
    ERA_AUTONOMY_BONUS[attrs.era_bucket] * -1 +
    DRIVETRAIN_AUTONOMY_MODIFIER[attrs.drivetrain_guess] * -1;

  return {
    mobility_endurance: Math.max(-4, Math.min(4, mobility_endurance)),
    complexity_simplicity: Math.max(-4, Math.min(4, complexity_simplicity)),
    stealth_presence: Math.max(-4, Math.min(4, stealth_presence)),
    dependency_autonomy: Math.max(-4, Math.min(4, dependency_autonomy)),
  };
}

function scoresToLeans(scores) {
  return {
    mobility: scores.mobility_endurance >= 0,
    complexity: scores.complexity_simplicity >= 0,
    stealth: scores.stealth_presence >= 0,
    dependency: scores.dependency_autonomy >= 0,
  };
}

function leansToKey(leans) {
  return [
    leans.mobility ? 'T' : 'F',
    leans.complexity ? 'T' : 'F',
    leans.stealth ? 'T' : 'F',
    leans.dependency ? 'T' : 'F',
  ].join('');
}

function calculateDoctrineConfidence(scores) {
  const axisValues = [
    Math.abs(scores.mobility_endurance),
    Math.abs(scores.complexity_simplicity),
    Math.abs(scores.stealth_presence),
    Math.abs(scores.dependency_autonomy),
  ];
  
  let totalSignal = 0;
  for (const val of axisValues) {
    if (val >= 3) totalSignal += 25;
    else if (val === 2) totalSignal += 20;
    else if (val === 1) totalSignal += 10;
    else totalSignal += 0;
  }
  
  return Math.min(100, totalSignal);
}

function isBorderlineCase(scores, confidence) {
  const axisValues = [
    Math.abs(scores.mobility_endurance),
    Math.abs(scores.complexity_simplicity),
    Math.abs(scores.stealth_presence),
    Math.abs(scores.dependency_autonomy),
  ];
  
  const nearZeroCount = axisValues.filter(v => v <= 1).length;
  return nearZeroCount >= 2 || confidence < 60;
}

function applyArchetypeNudges(scores, ctx) {
  const adjusted = { ...scores };
  let adjustment = null;
  
  const makeModel = `${ctx.make || ''} ${ctx.model || ''}`.toLowerCase();
  const isEV = makeModel.includes('tesla') || makeModel.includes('rivian') || makeModel.includes('lucid');
  const isLuxury = makeModel.includes('mercedes') || makeModel.includes('bmw') || makeModel.includes('audi') || makeModel.includes('lexus') || makeModel.includes('porsche');
  const isClassicEra = ctx.era_bucket === '80s' || ctx.era_bucket === '90s';
  
  if (ctx.body_class === 'pickup' || ctx.body_class === 'van') {
    if (scores.mobility_endurance > -2) {
      adjusted.mobility_endurance = -2;
      adjustment = 'Heavy utility vehicle: forced toward endurance archetype';
    }
  }
  
  if (ctx.body_class === 'SUV' && scores.mobility_endurance > -1) {
    adjusted.mobility_endurance = -1;
    adjustment = 'SUV: nudged toward endurance archetype';
  }
  
  if (isEV) {
    adjusted.dependency_autonomy = Math.min(4, scores.dependency_autonomy + 2);
    adjustment = 'Electric vehicle: infrastructure dependency penalty applied';
  }
  
  if (isLuxury && !isEV) {
    if (scores.stealth_presence > -2) {
      adjusted.stealth_presence = Math.max(-4, scores.stealth_presence - 1);
      adjustment = 'Luxury vehicle: nudged toward presence/idol territory';
    }
  }
  
  return { adjustedScores: adjusted, adjustment };
}

function applyTieBreak(scores, ctx) {
  const adjusted = { ...scores };
  let adjustment = null;
  
  const makeModel = `${ctx.make || ''} ${ctx.model || ''}`.toLowerCase();
  
  if (makeModel.includes('outback') || makeModel.includes('forester') || makeModel.includes('crosstrek')) {
    if (Math.abs(scores.mobility_endurance) <= 1) {
      adjusted.mobility_endurance = Math.max(-4, scores.mobility_endurance - 1);
      adjustment = 'Subaru wagon/crossover: nudged toward endurance';
    }
  }
  
  if (ctx.drivetrain === 'AWD' || ctx.drivetrain === '4WD') {
    if (scores.mobility_endurance >= -1 && scores.mobility_endurance <= 1 && adjustment === null) {
      adjusted.mobility_endurance = -2;
      adjustment = 'AWD/4WD system: forced toward endurance';
    }
  }
  
  return { adjustedScores: adjusted, adjustment };
}

function classifyVehicle(attrs) {
  const rawScores = calculateAxisScores(attrs);
  const doctrineConfidence = calculateDoctrineConfidence(rawScores);
  const borderline = isBorderlineCase(rawScores, doctrineConfidence);
  
  let workingScores = { ...rawScores };
  let tieBreakAdjustment;
  
  const tieBreakCtx = {
    make: attrs.detectedMake,
    model: attrs.detectedModel,
    year: attrs.detectedYear,
    body_class: attrs.body_class,
    drivetrain: attrs.drivetrain_guess,
    era_bucket: attrs.era_bucket,
  };
  
  const archetypeResult = applyArchetypeNudges(workingScores, tieBreakCtx);
  if (archetypeResult.adjustment) {
    workingScores = archetypeResult.adjustedScores;
    tieBreakAdjustment = archetypeResult.adjustment;
  }
  
  if (borderline && !tieBreakAdjustment) {
    const { adjustedScores, adjustment } = applyTieBreak(workingScores, tieBreakCtx);
    if (adjustment) {
      workingScores = adjustedScores;
      tieBreakAdjustment = adjustment;
    }
  }
  
  const finalLeans = scoresToLeans(workingScores);
  const finalKey = leansToKey(finalLeans);
  const finalDoctrine = DOCTRINE_LOOKUP[finalKey] || 'THE COURIER';
  
  return {
    doctrine: finalDoctrine,
    creed: DOCTRINES[finalDoctrine],
    axisScores: workingScores,
    axisLeans: finalLeans,
    doctrineConfidence,
    tieBreaker: !!tieBreakAdjustment,
    tieBreakReason: tieBreakAdjustment,
  };
}

export function classifyFromEvidence(evidence) {
  const attrs = evidenceToAttributes(evidence);
  return classifyVehicle(attrs);
}

const SCORE_BAND_ORDINAL = { 'ENDGAME': 5, 'ASSET': 4, 'LIMITED': 3, 'SHORT_TERM': 2, 'RISK': 1, 'DEAD_WEIGHT': 0 };
const EXPECTED_BAND_BY_DOCTRINE = {
  'THE WAR MACHINE': 'ASSET', 'THE BASTION': 'ASSET', 'THE HAULER': 'ASSET', 'THE BRUISER': 'ASSET',
  'THE NOMAD': 'LIMITED', 'THE SCOUT': 'LIMITED', 'THE INTERCEPTOR': 'LIMITED', 'THE RUNNER': 'LIMITED',
  'THE COURIER': 'LIMITED', 'THE MULE': 'LIMITED', 'THE DRIFTER': 'LIMITED', 'THE GHOST': 'LIMITED',
  'THE IDOL': 'SHORT_TERM', 'THE RELIC': 'SHORT_TERM', 'THE GAMBLER': 'SHORT_TERM', 'THE LIABILITY': 'RISK',
};
const EXOTIC_MAKES_TIER_3 = ['ferrari', 'lamborghini', 'mclaren', 'bugatti', 'rolls-royce', 'bentley'];
const EXOTIC_MAKES_TIER_2 = ['lotus', 'aston martin', 'maserati', 'alfa romeo', 'porsche'];

function getScoreBand(score) {
  if (score >= 85) return 'ENDGAME';
  if (score >= 70) return 'ASSET';
  if (score >= 55) return 'LIMITED';
  if (score >= 40) return 'SHORT_TERM';
  if (score >= 25) return 'RISK';
  return 'DEAD_WEIGHT';
}

export function computeRarity(evidence, survivabilityScore, doctrine) {
  const reasons = [];
  
  let A = 0;
  const makeLower = (evidence.make || '').toLowerCase();
  const hasKnownIdentity = evidence.make && evidence.model;
  
  if (hasKnownIdentity) {
    if (evidence.body_class === 'sports_car') A += 2;
    else if (evidence.body_class === 'other') A += 2;
  } else {
    A += 1;
  }
  
  if (EXOTIC_MAKES_TIER_3.some(m => makeLower.includes(m))) A = Math.max(A, 3);
  else if (EXOTIC_MAKES_TIER_2.some(m => makeLower.includes(m))) A = Math.max(A, 2);
  
  A = Math.min(4, Math.max(0, A));
  if (A > 0) reasons.push({ label: 'Uncommon make/body', points: A });
  
  const actualBand = getScoreBand(survivabilityScore);
  const expectedBand = EXPECTED_BAND_BY_DOCTRINE[doctrine] || 'LIMITED';
  const delta = SCORE_BAND_ORDINAL[actualBand] - SCORE_BAND_ORDINAL[expectedBand];
  
  let B = 0;
  if (delta >= 4) B = 4;
  else if (delta === 3) B = 3;
  else if (delta === 2) B = 2;
  else if (delta === 1) B = 1;
  B = Math.min(4, Math.max(0, B));
  if (B > 0) reasons.push({ label: 'Outperformed expectation', points: B });
  
  let C = 0;
  if (evidence.era_bucket === 'pre_1990') C = 3;
  else if (evidence.era_bucket === '1990s') C = 2;
  else if (evidence.era_bucket === '2000s') C = 1;
  else if (evidence.era_bucket === '2010s') C = 1;
  C = Math.min(3, Math.max(0, C));
  if (C > 0) reasons.push({ label: 'Era survivor', points: C });
  
  let D = 0;
  if (evidence.config_flags.has_manual_transmission === true) D += 1;
  if (evidence.config_flags.has_diesel_engine === true) D += 1;
  if (evidence.config_flags.has_true_4wd === true) D += 1;
  if (evidence.config_flags.heavily_modified === true) D += 1;
  D = Math.min(3, D);
  if (D > 0) reasons.push({ label: 'Uncommon configuration', points: D });
  
  let E = 0;
  if (evidence.condition.state === 'exceptional' && evidence.condition.confidence >= 0.7) E = 3;
  else if (evidence.condition.state === 'clean' && evidence.condition.confidence >= 0.6) E = 1;
  E = Math.min(3, Math.max(0, E));
  if (E > 0) reasons.push({ label: 'Condition outlier', points: E });
  
  const totalPoints = Math.min(17, A + B + C + D + E);
  
  let tier;
  if (totalPoints >= 15) tier = 'MYTHIC';
  else if (totalPoints >= 11) tier = 'EPIC';
  else if (totalPoints >= 7) tier = 'RARE';
  else if (totalPoints >= 4) tier = 'UNCOMMON';
  else tier = 'COMMON';
  
  return {
    rarity_points: totalPoints,
    rarity_tier: tier,
    rarity_reasons: reasons.map(r => r.label),
    debug: { A_prevalence: A, B_delta: B, C_era: C, D_config: D, E_condition: E },
  };
}
