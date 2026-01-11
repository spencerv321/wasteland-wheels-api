import { eraBucketToLegacy, bodyClassToLegacy } from './evidence.js';

const PLATFORM_BASE_SCORES = {
  'legendary_durability': 28,
  'proven_reliable': 24,
  'average': 20,
  'over_engineered': 14,
  'ev_high_failure': 10,
};

const PARTS_BASE_SCORES = {
  'fleet_workhorse': 20,
  'common': 18,
  'modern_common': 15,
  'luxury_low_volume': 10,
  'proprietary_ev': 5,
};

const OFFROAD_BASE_SCORES = {
  'true_offroad': 18,
  'awd_light_offroad': 14,
  'urban_suburban': 10,
  'low_clearance': 6,
};

const DRIVETRAIN_MOBILITY_MODIFIER = {
  '4WD': 6,
  'AWD': 4,
  'RWD': 1,
  'FWD': 0,
  'unknown': 0,
};

const BODY_MOBILITY_MODIFIER = {
  'pickup': 3,
  'van': 3,
  'SUV': 1,
  'wagon': 1,
  'sedan': 0,
  'hatchback': 0,
  'coupe': 0,
  'sports_car': -3,
  'other': 0,
};

const ELECTRONICS_BASE_SCORES = {
  'minimal': 18,
  'moderate': 14,
  'heavy': 10,
  'software_dependent': 4,
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function inferPlatformType(evidence) {
  const makeModel = `${evidence.make || ''} ${evidence.model || ''}`.toLowerCase();
  
  if (evidence.fuel_type === 'electric') return 'ev_high_failure';
  
  if (evidence.config_flags.has_known_reliability === true) {
    if (evidence.config_flags.has_true_4wd === true || evidence.era_bucket === 'pre_1990' || evidence.era_bucket === '1990s') {
      return 'legendary_durability';
    }
    return 'proven_reliable';
  }
  
  if (makeModel.includes('land cruiser') || makeModel.includes('hilux') || makeModel.includes('tacoma') ||
      makeModel.includes('4runner') || makeModel.includes('defender')) {
    return 'legendary_durability';
  }
  
  if (makeModel.includes('honda') || makeModel.includes('toyota') || makeModel.includes('lexus') ||
      makeModel.includes('mazda') || makeModel.includes('subaru')) {
    return 'proven_reliable';
  }
  
  if (evidence.config_flags.has_known_reliability === false) {
    return 'over_engineered';
  }
  
  if (evidence.config_flags.is_luxury === true || 
      makeModel.includes('bmw') || makeModel.includes('mercedes') || makeModel.includes('audi') ||
      makeModel.includes('porsche') || makeModel.includes('jaguar')) {
    return 'over_engineered';
  }
  
  return 'average';
}

function inferPartsAvailability(evidence) {
  if (evidence.fuel_type === 'electric') return 'proprietary_ev';
  
  if (evidence.config_flags.is_fleet_workhorse === true) return 'fleet_workhorse';
  if (evidence.config_flags.has_high_parts_availability === true) return 'fleet_workhorse';
  
  const makeModel = `${evidence.make || ''} ${evidence.model || ''}`.toLowerCase();
  
  if (evidence.config_flags.is_luxury === true ||
      makeModel.includes('bmw') || makeModel.includes('mercedes') || makeModel.includes('porsche')) {
    return 'luxury_low_volume';
  }
  
  if (evidence.era_bucket === '2010s' || evidence.era_bucket === '2020s') {
    return 'modern_common';
  }
  
  return 'common';
}

function inferOffroadCapability(evidence) {
  if (evidence.config_flags.has_true_4wd === true) return 'true_offroad';
  if (evidence.config_flags.heavily_modified === true && (evidence.body_class === 'pickup' || evidence.body_class === 'SUV')) {
    return 'true_offroad';
  }
  
  if (evidence.drivetrain === '4WD') return 'true_offroad';
  if (evidence.drivetrain === 'AWD') return 'awd_light_offroad';
  
  if (evidence.body_class === 'sports_car' || evidence.body_class === 'coupe') return 'low_clearance';
  if (evidence.body_class === 'sedan' || evidence.body_class === 'hatchback') return 'urban_suburban';
  
  return 'urban_suburban';
}

function inferElectronicsLevel(evidence) {
  if (evidence.fuel_type === 'electric') return 'software_dependent';
  
  if (evidence.era_bucket === 'pre_1990') return 'minimal';
  if (evidence.era_bucket === '1990s') return 'minimal';
  if (evidence.era_bucket === '2000s') return 'moderate';
  if (evidence.era_bucket === '2010s') return 'moderate';
  if (evidence.era_bucket === '2020s') return 'heavy';
  
  return 'moderate';
}

function evidenceToSurvivabilityAttrs(evidence) {
  const isEV = evidence.fuel_type === 'electric';
  const isDiesel = evidence.fuel_type === 'diesel' || evidence.config_flags.has_diesel_engine === true;
  const isHybrid = evidence.fuel_type === 'hybrid';
  const isManual = evidence.transmission === 'manual' || evidence.config_flags.has_manual_transmission === true;
  
  let engine_type = 'naturally_aspirated';
  if (isEV) engine_type = 'electric';
  else if (isHybrid) engine_type = 'hybrid';
  else if (isDiesel) engine_type = 'diesel';
  else if (evidence.config_flags.has_turbo_supercharger === true) engine_type = 'turbo';
  
  let transmission = 'automatic';
  if (isManual) transmission = 'manual';
  else if (evidence.transmission === 'cvt') transmission = 'cvt';
  else if (evidence.transmission !== 'unknown') transmission = evidence.transmission;
  
  let fuel_type = 'gasoline';
  if (isEV) fuel_type = 'electric';
  else if (isHybrid) fuel_type = 'hybrid';
  else if (isDiesel) fuel_type = 'diesel';
  else if (evidence.fuel_type !== 'unknown') fuel_type = evidence.fuel_type;
  
  let drivetrain = evidence.drivetrain;
  if (evidence.config_flags.has_true_4wd === true && drivetrain === 'unknown') {
    drivetrain = '4WD';
  } else if (evidence.config_flags.has_true_4wd === true && drivetrain !== '4WD') {
    drivetrain = '4WD';
  }
  
  const hasKnownReliability = evidence.config_flags.has_known_reliability === true;
  const hasKnownFailures = evidence.config_flags.has_known_reliability === false;
  
  const makeModel = `${evidence.make || ''} ${evidence.model || ''}`.toLowerCase();
  const isLongProductionRun = makeModel.includes('f-150') || makeModel.includes('civic') || 
    makeModel.includes('corolla') || makeModel.includes('camry') || makeModel.includes('accord') ||
    makeModel.includes('land cruiser') || makeModel.includes('wrangler');
  
  return {
    make: evidence.make || 'Unknown',
    model: evidence.model || 'Vehicle',
    year: evidence.year,
    body_class: bodyClassToLegacy(evidence.body_class),
    drivetrain,
    engine_type,
    fuel_type,
    transmission,
    electronics_level: inferElectronicsLevel(evidence),
    platform_type: inferPlatformType(evidence),
    parts_availability: inferPartsAvailability(evidence),
    offroad_capability: inferOffroadCapability(evidence),
    is_luxury: evidence.config_flags.is_luxury === true,
    has_turbo_supercharger: evidence.config_flags.has_turbo_supercharger === true,
    has_known_failures: hasKnownFailures,
    is_long_production_run: isLongProductionRun,
    has_high_parts_interchangeability: evidence.config_flags.has_high_parts_availability === true || evidence.config_flags.is_fleet_workhorse === true,
    requires_premium_fuel: evidence.config_flags.requires_premium_fuel === true,
    has_ota_updates: isEV || (evidence.era_bucket === '2020s' && evidence.config_flags.is_luxury === true),
    has_dealer_locks: isEV || evidence.config_flags.is_luxury === true,
  };
}

function calculateSurvivabilityScore(attrs) {
  const mechanicalMods = [];
  let mechanicalBase = PLATFORM_BASE_SCORES[attrs.platform_type] || 20;
  
  if (attrs.engine_type === 'naturally_aspirated') {
    mechanicalMods.push({ name: 'Naturally aspirated', value: 2 });
  }
  if (attrs.engine_type === 'diesel' || attrs.fuel_type === 'diesel') {
    mechanicalMods.push({ name: 'Diesel engine', value: 2 });
  }
  if (attrs.has_turbo_supercharger || attrs.engine_type === 'turbo' || attrs.engine_type === 'supercharged') {
    mechanicalMods.push({ name: 'Forced induction', value: -2 });
  }
  if (attrs.has_known_failures) {
    mechanicalMods.push({ name: 'Known systemic failures', value: -3 });
  }
  if (attrs.is_luxury && attrs.platform_type !== 'legendary_durability') {
    mechanicalMods.push({ name: 'Luxury performance tuning', value: -2 });
  }
  
  const mechanicalModTotal = clamp(mechanicalMods.reduce((sum, m) => sum + m.value, 0), -5, 5);
  const mechanicalFinal = clamp(mechanicalBase + mechanicalModTotal, 0, 30);

  const repairMods = [];
  let repairBase = PARTS_BASE_SCORES[attrs.parts_availability] || 15;
  
  if (attrs.transmission === 'manual') {
    repairMods.push({ name: 'Manual transmission', value: 2 });
  }
  if (attrs.has_high_parts_interchangeability) {
    repairMods.push({ name: 'High parts interchangeability', value: 2 });
  }
  if (attrs.is_long_production_run) {
    repairMods.push({ name: 'Long production run', value: 2 });
  }
  if (attrs.is_luxury) {
    repairMods.push({ name: 'Luxury brand parts penalty', value: -3 });
  }
  if (attrs.has_dealer_locks) {
    repairMods.push({ name: 'Dealer-locked systems', value: -3 });
  }
  
  const repairModTotal = clamp(repairMods.reduce((sum, m) => sum + m.value, 0), -7, 7);
  const repairFinal = clamp(repairBase + repairModTotal, 0, 25);

  const mobilityMods = [];
  let mobilityBase = OFFROAD_BASE_SCORES[attrs.offroad_capability] || 10;
  
  const drivetrainMod = DRIVETRAIN_MOBILITY_MODIFIER[attrs.drivetrain] || 0;
  if (drivetrainMod !== 0) {
    mobilityMods.push({ name: `${attrs.drivetrain} drivetrain`, value: drivetrainMod });
  }
  
  const bodyMod = BODY_MOBILITY_MODIFIER[attrs.body_class] || 0;
  if (bodyMod !== 0) {
    mobilityMods.push({ name: `${attrs.body_class} body`, value: bodyMod });
  }
  
  const mobilityFinal = clamp(mobilityBase + mobilityMods.reduce((sum, m) => sum + m.value, 0), 0, 25);

  const autonomyMods = [];
  let autonomyBase = ELECTRONICS_BASE_SCORES[attrs.electronics_level] || 10;
  
  if (attrs.fuel_type === 'diesel') {
    autonomyMods.push({ name: 'Diesel fuel', value: 2 });
  }
  if (attrs.transmission === 'manual') {
    autonomyMods.push({ name: 'Manual transmission', value: 1 });
  }
  if (attrs.requires_premium_fuel) {
    autonomyMods.push({ name: 'Requires premium fuel', value: -1 });
  }
  if (attrs.has_ota_updates) {
    autonomyMods.push({ name: 'OTA updates / software locks', value: -3 });
  }
  if (attrs.fuel_type === 'electric') {
    autonomyMods.push({ name: 'EV infrastructure dependency', value: -4 });
  }
  
  const autonomyModTotal = clamp(autonomyMods.reduce((sum, m) => sum + m.value, 0), -5, 5);
  const autonomyFinal = clamp(autonomyBase + autonomyModTotal, 0, 20);

  const total = clamp(mechanicalFinal + repairFinal + mobilityFinal + autonomyFinal, 0, 100);

  let tier;
  if (total >= 85) tier = 'Endgame Survivor';
  else if (total >= 70) tier = 'Dependable Asset';
  else if (total >= 55) tier = 'Functional but Limited';
  else if (total >= 40) tier = 'Short-Term Utility';
  else if (total >= 25) tier = 'Critical Risk';
  else tier = 'Dead Weight';

  return {
    mechanical: { base: mechanicalBase, modifiers: mechanicalMods, final: mechanicalFinal },
    repair: { base: repairBase, modifiers: repairMods, final: repairFinal },
    mobility: { base: mobilityBase, modifiers: mobilityMods, final: mobilityFinal },
    autonomy: { base: autonomyBase, modifiers: autonomyMods, final: autonomyFinal },
    total,
    tier,
  };
}

export function calculateSurvivabilityFromEvidence(evidence) {
  const attrs = evidenceToSurvivabilityAttrs(evidence);
  return calculateSurvivabilityScore(attrs);
}
