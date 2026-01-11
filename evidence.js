export function getEraBucket(year) {
  if (year === null) return 'unknown';
  if (year < 1990) return 'pre_1990';
  if (year < 2000) return '1990s';
  if (year < 2010) return '2000s';
  if (year < 2020) return '2010s';
  return '2020s';
}

export function createDefaultEvidence() {
  return {
    make: null,
    model: null,
    year: null,
    body_class: 'unknown',
    era_bucket: 'unknown',
    drivetrain: 'unknown',
    fuel_type: 'unknown',
    transmission: 'unknown',
    complexity_level: 'med',
    stealth_level: 'med',
    presence_level: 'med',
    autonomy_level: 'med',
    mobility_level: 'med',
    config_flags: {
      has_true_4wd: null,
      has_manual_transmission: null,
      has_diesel_engine: null,
      heavily_modified: null,
      is_fleet_workhorse: null,
      has_known_reliability: null,
      is_luxury: null,
      has_turbo_supercharger: null,
      requires_premium_fuel: null,
      has_high_parts_availability: null,
    },
    condition: {
      state: 'average',
      source: 'default',
      confidence: 0.5,
      cues: '',
    },
    visual_cues: '',
    flavor_text: '',
    confidence: {
      overall: 0.5,
      structural: 0.5,
      config: 0.5,
      condition: 0.5,
    },
    sources: {
      structural_source: 'unknown',
      config_source: 'unknown',
      condition_source: 'default',
    },
  };
}

export function computeOverallConfidence(confidence) {
  const weighted = (0.45 * confidence.structural) + (0.25 * confidence.condition) + (0.30 * confidence.config);
  return Math.max(0, Math.min(1, weighted));
}

export function eraBucketToLegacy(era) {
  switch (era) {
    case 'pre_1990': return '80s';
    case '1990s': return '90s';
    case '2000s': return '00s';
    case '2010s': return '10s';
    case '2020s': return '20s';
    case 'unknown': return '00s';
  }
}

export function bodyClassToLegacy(bc) {
  if (bc === 'unknown') return 'other';
  return bc;
}
