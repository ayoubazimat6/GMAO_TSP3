// Enriched reference data, FR/EN designations, nominal motor currents,
// Areas/Sub-areas registry, flexible weekly schedules, routines, checklists,
// periodicity templates, spare parts, habilitations, and failure codes for GMAO TSP3.
window.GMAO_SEED = (function () {
  const AREA_LABELS = {
    G: 'GRA · Granulation',
    GRA: 'GRA · Granulation',
    S: 'SOL · Solubilization',
    SOL: 'SOL · Solubilization',
    T: 'STA · Stabilizer',
    STA: 'STA · Stabilizer',
    U: 'OSBL · Utilités & Stockage',
    Q: 'OSBL · Acides & Eau potable',
    OSBL: 'OSBL · Utilités & Stockage',
    ALL: 'SITE · Transverse',
    SITE: 'SITE · Transverse'
  };

  const DEFAULT_AREAS = [
    { code: 'GRA', name: 'Granulation', subareas: [] },
    { code: 'SOL', name: 'Solubilization', subareas: [] },
    { code: 'STA', name: 'Stabilizer', subareas: [] },
    { code: 'OSBL', name: 'Utilités & Stockage (OSBL)', subareas: [] },
    { code: 'SITE', name: 'Transverse / Site', subareas: [] }
  ];

  function areaGroup(code) {
    const c = String(code || '').trim().toUpperCase();
    if (c === 'G' || c === 'GRA') return 'GRA';
    if (c === 'S' || c === 'SOL') return 'SOL';
    if (c === 'T' || c === 'STA') return 'STA';
    if (c === 'U' || c === 'Q' || c === 'OSBL') return 'OSBL';
    if (c === 'ALL' || c === 'SITE' || !c) return 'SITE';
    return c;
  }

  // Exclude non-installed motorized conveyor cleaning brushes (CA / G_CA_BC*)
  function isRemovedBrush(a) {
    const code = String(a?.code || '').toUpperCase();
    const typ = String(a?.type || '').toUpperCase();
    const tag = String(a?.tag || '').toUpperCase();
    const name = String(a?.name || '').toLowerCase();
    return code === 'CA' || typ === 'CA' || /_CA_?BC/.test(tag) || name.includes('cepillo');
  }

  function normalizeZoneName(z) {
    const s = String(z || '').trim();
    if (!s) return '';
    if (s === 'SecundaryScreening') return 'SecondaryScreening';
    if (s === 'Secundary Recycle') return 'Secondary Recycle';
    if (s === 'Stabiliser') return 'Stabilizer';
    if (s === 'Scrubbers 4' || s === 'Scrubber 4') return 'Scrubber Granulation';
    if (s === 'Scrubber 1') return 'Scrubber1';
    if (s === 'Scrubber 2') return 'Scrubber2';
    if (s === 'Scrubber 3') return 'Scrubber3';
    return s;
  }

  function inferZone(a) {
    const existing = normalizeZoneName(a.zone);
    if (existing) return existing;
    const tag = (a.tag || '').toUpperCase();
    const name = (a.name || '').toLowerCase();
    if (tag.startsWith('G_BR_') || tag.startsWith('G_FN_BR') || tag.startsWith('G_RE_') || /^G_PM_1[2-9]$/.test(tag) || name.includes('burner') || name.includes('quemador')) {
      return 'Burner';
    }
    if (/^G_PM_(9|10|11)$/.test(tag) || name.includes('g_cd_1')) {
      return 'Final Granulation';
    }
    if (tag.startsWith('G_VB_SR') || tag.startsWith('G_VB_SP') || /^G_DV_1[2-5]$/.test(tag) || name.includes('cribado secundario')) {
      return 'SecondaryScreening';
    }
    if (tag.startsWith('T_')) return 'Stabilizer';
    if (tag.startsWith('S_')) return 'Solubilization';
    if (tag.includes('VISIO') || tag.includes('POWER')) return 'Documentation PFD';
    return 'Non attribué';
  }

  // Translate Spanish technical terms to English and produce clean bilingual FR / EN designation
  function translateToBilingual(rawName, asset) {
    const s = String(rawName || '').trim();
    if (!s) return `${asset.tag || 'Équipement'} / ${asset.tag || 'Equipment'}`;
    // Already formatted cleanly FR / EN without Spanish markers? Keep user's custom edit unless it contains Spanish
    const hasSpanish = /(tolvas?|puertas?\s+finos|bandeja|cribado|revolver|arastre|giro|reparto|resistencia|mochila|quemador|cuadro de mantenimiento|dosificacion|granulador|estabilizer|no se instala|granulación|solubilización|pumo|\bform\b|\by\b)/i.test(s);
    if (s.includes(' / ') && !hasSpanish) return s;

    let en = s
      .replace(/\(NO SE INSTALA\)/gi, '(Not installed)')
      .replace(/\(Estabilizer\)/gi, '(Stabilizer)')
      .replace(/\(FUTURE\)/gi, '(Future)')
      .replace(/^Circuito Tolvas\s*(\d+)\s*\+\s*([^.]+)\.\s*Motor\s*(\d+)/i, 'Hopper circuit $1 + $2. Motor $3')
      .replace(/^Puertas finos\s+(.+)/i, 'Fines gate $1')
      .replace(/^Bandeja vibrante\s+([^.]+)\.\s*Motor\s*(\d+)/i, 'Vibrating tray $1. Motor $2')
      .replace(/^Vibrador bandeja distribuci[oó]n revolver cribado primario\.\s*Cribas\s*([^M]+?)Motor\s*(\d+)/i, 'Primary screening distributor tray vibrator. Screens $1Motor $2')
      .replace(/^Vibrador bandeja distribuci[oó]n revolver cribado secundario\.\s*Cribas\s*([^M]+?)Motor\s*(\d+)/i, 'Secondary screening distributor tray vibrator. Screens $1Motor $2')
      .replace(/^Vibrador bandeja tamizadora revolver cribado primario a\s*([^.]+)\.\s*Motor\s*(\d+)/i, 'Primary screening sieve tray vibrator to $1. Motor $2')
      .replace(/^Vibrador bandeja tamizadora revolver cribado secundario a\s*([^.]+)\.\s*Motor\s*(\d+)/i, 'Secondary screening sieve tray vibrator to $1. Motor $2')
      .replace(/^Motor arastre revolver cribado primario\.\s*Cribas\s*(.+)/i, 'Primary screening distributor drive motor. Screens $1')
      .replace(/^Motor arastre revolver cribado secundario\.\s*Cribas\s*(.+)/i, 'Secondary screening distributor drive motor. Screens $1')
      .replace(/^Motor giro revolver cribado primario\.\s*Cribas\s*(.+)/i, 'Primary screening distributor rotation motor. Screens $1')
      .replace(/^Motor giro revolver cribado secundario\.\s*Cribas\s*(.+)/i, 'Secondary screening distributor rotation motor. Screens $1')
      .replace(/^Diverter reparto a\s+(\S+)\s+y\s+(\S+)/i, 'Diverter to $1 and $2')
      .replace(/^Resistencia mochila quemador\s*(\d+)\s*\(([^)]+)\)/i, 'Burner heater $1 ($2)')
      .replace(/^Cuadro de mantenimiento/i, 'Maintenance cabinet')
      .replace(/^Alveolar dosificacion Roca\s+(.+)/i, 'Rock dosing rotary valve $1')
      .replace(/^Alveolar dosificacion\s+(.+)/i, 'Dosing rotary valve $1')
      .replace(/^Granulador\s*(\d+)/i, 'Granulator $1')
      .replace(/^Stabilizator\s*(\d*)\s*M(\d+)/i, 'Stabilizer $1 Motor $2')
      .replace(/^Stabilizator\s*(\d+)/i, 'Stabilizer $1')
      .replace(/granulaci[oó]n\/solubilizaci[oó]n/gi, 'granulation/solubilization')
      .replace(/\bSosa\b/g, 'Soda')
      .replace(/\bsosa\b/g, 'soda')
      .replace(/\bRoca\b/gi, 'Rock')
      .replace(/\bPumo\b/gi, 'Pump')
      .replace(/^FORM\s+/i, 'FROM ')
      .replace(/\by\b/g, '&')
      .replace(/scrubbe\s+solubilization/gi, 'scrubbers solubilization')
      .replace(/without frequency converter\s*\)/i, 'without VFD)')
      .trim();

    // Generate French counterpart from clean English
    let fr = en
      .replace(/\(Not installed\)/gi, '(Non installé)')
      .replace(/\(Future\)/gi, '(Futur)')
      .replace(/Hopper circuit/gi, 'Circuit trémies')
      .replace(/Fines gate/gi, 'Trappe fines')
      .replace(/Vibrating tray/gi, 'Plateau vibrant')
      .replace(/Primary screening distributor tray vibrator\.\s*Screens/gi, 'Vibreur plateau distributeur cribles primaires · Cribles')
      .replace(/Secondary screening distributor tray vibrator\.\s*Screens/gi, 'Vibreur plateau distributeur cribles secondaires · Cribles')
      .replace(/Primary screening sieve tray vibrator to/gi, 'Vibreur plateau tamiseur cribles primaires vers')
      .replace(/Secondary screening sieve tray vibrator to/gi, 'Vibreur plateau tamiseur cribles secondaires vers')
      .replace(/Primary screening distributor drive motor\.\s*Screens/gi, 'Moteur entraînement distributeur cribles primaires · Cribles')
      .replace(/Secondary screening distributor drive motor\.\s*Screens/gi, 'Moteur entraînement distributeur cribles secondaires · Cribles')
      .replace(/Primary screening distributor rotation motor\.\s*Screens/gi, 'Moteur rotation distributeur cribles primaires · Cribles')
      .replace(/Secondary screening distributor rotation motor\.\s*Screens/gi, 'Moteur rotation distributeur cribles secondaires · Cribles')
      .replace(/Burner heater/gi, 'Résistance chauffante brûleur')
      .replace(/Maintenance cabinet/gi, 'Armoire de maintenance')
      .replace(/Rock dosing rotary valve/gi, 'Écluse alvéolaire dosage roche')
      .replace(/Dosing rotary valve/gi, 'Écluse alvéolaire dosage')
      .replace(/Alveolar valve from/gi, 'Écluse alvéolaire de')
      .replace(/Alveolar (\d+) valve from/gi, 'Écluse alvéolaire $1 de')
      .replace(/Telescopic belt conveyor from/gi, 'Convoyeur télescopique de')
      .replace(/Belt conveyor rock raw material from/gi, 'Convoyeur roche brute de')
      .replace(/Belt conveyor stabilization from/gi, 'Convoyeur stabilisation de')
      .replace(/Belt conveyor from/gi, 'Convoyeur à bande de')
      .replace(/Screw feed mill/gi, 'Vis d’alimentation broyeur')
      .replace(/Rejecting screw feeder to/gi, 'Vis retour rejets vers')
      .replace(/Screw from/gi, 'Vis de')
      .replace(/Collector fine Line pair to/gi, 'Collecteur fines ligne paire vers')
      .replace(/Collector fine Line unpair to/gi, 'Collecteur fines ligne impaire vers')
      .replace(/Collector for filters line to/gi, 'Collecteur ligne filtres vers')
      .replace(/Collector for line (\d+) mills \(pairs\) to/gi, 'Collecteur broyeurs ligne $1 (pairs) vers')
      .replace(/Collector for line (\d+) mills \(unpairs\) to/gi, 'Collecteur broyeurs ligne $1 (impairs) vers')
      .replace(/Collector good material line/gi, 'Collecteur bon produit ligne')
      .replace(/Combustion air fan to/gi, 'Ventilateur air combustion vers')
      .replace(/Dilution air fan to/gi, 'Ventilateur air dilution vers')
      .replace(/Pendulum fan mill/gi, 'Ventilateur broyeur pendulaire')
      .replace(/Filter fan mill/gi, 'Filtre ventilateur broyeur')
      .replace(/Fan from scrubber/gi, 'Ventilateur scrubber')
      .replace(/Fan from filter/gi, 'Ventilateur filtre')
      .replace(/Feed hopper/gi, 'Trémie alimentation')
      .replace(/Vibrator supply from/gi, 'Vibreur alimentation de')
      .replace(/Vibrator hopper/gi, 'Vibreur trémie')
      .replace(/Vibrator silo/gi, 'Vibreur silo')
      .replace(/Vibrator Buffer/gi, 'Vibreur tampon')
      .replace(/Vibrator/gi, 'Vibreur')
      .replace(/Diverter granulation from/gi, 'Divertisseur granulation de')
      .replace(/Diverter stabilization from/gi, 'Divertisseur stabilisation de')
      .replace(/Diverter from/gi, 'Divertisseur de')
      .replace(/Diverter to/gi, 'Divertisseur vers')
      .replace(/Elevator from/gi, 'Élévateur de')
      .replace(/Redler from filter/gi, 'Redler filtre')
      .replace(/Redler from/gi, 'Redler de')
      .replace(/Filter from screen mills/gi, 'Filtre broyeurs crible')
      .replace(/Filter from screen/gi, 'Filtre crible')
      .replace(/Filter from/gi, 'Filtre de')
      .replace(/Filter Conditioner/gi, 'Filtre conditionneur')
      .replace(/Filter Cooler/gi, 'Filtre refroidisseur')
      .replace(/Filter Dryer/gi, 'Filtre sécheur')
      .replace(/Mill screen/gi, 'Broyeur crible')
      .replace(/Retractable tube mill/gi, 'Broyeur tube rétractable')
      .replace(/ATEX Mill/gi, 'Broyeur ATEX')
      .replace(/Screen (\d+) stabilizer/gi, 'Crible $1 stabilizer')
      .replace(/\bScreen\b/g, 'Crible')
      .replace(/\bDryer\b/g, 'Sécheur')
      .replace(/\bCooler\b/g, 'Refroidisseur')
      .replace(/\bGranulator\b/g, 'Granulateur')
      .replace(/\bConditioner\b/g, 'Conditionneur')
      .replace(/\bBurner\b/g, 'Brûleur')
      .replace(/\bReactor\b/g, 'Réacteur')
      .replace(/\bAgitator in phosphoric acid tank\b/gi, 'Agitateur bac acide phosphorique')
      .replace(/High pressure pump to clean \(without VFD\)/gi, 'Pompe haute pression nettoyage (sans variateur)')
      .replace(/Dosification of soda to scrubbers/gi, 'Dosage soude vers scrubbers')
      .replace(/Sulphuric acid peristaltic pump/gi, 'Pompe péristaltique acide sulfurique')
      .replace(/Phosphoric acid peristaltic pump/gi, 'Pompe péristaltique acide phosphorique')
      .replace(/Fuel pump/gi, 'Pompe fuel')
      .replace(/Fuel purge pump/gi, 'Pompe purge fuel')
      .replace(/Paraffin pump/gi, 'Pompe paraffine')
      .replace(/Paraffin purge pump/gi, 'Pompe purge paraffine')
      .replace(/Soda pump/gi, 'Pompe soude')
      .replace(/Soda purge pump/gi, 'Pompe purge soude')
      .replace(/Raw water pump of Pit OFAS/gi, 'Pompe eau brute fosse OFAS')
      .replace(/Pump scrubbers?/gi, 'Pompe scrubber')
      .replace(/Pump storm tank/gi, 'Pompe bassin orage')
      .replace(/Pump storm pit/gi, 'Pompe fosse orage')
      .replace(/Pump of mixed water acids to/gi, 'Pompe eaux acides mixtes vers')
      .replace(/Pump of mixed water additives to/gi, 'Pompe eaux additifs mixtes vers')
      .replace(/Pump of purges tank/gi, 'Pompe purge bacs')
      .replace(/Pump for the quality of phosphoric acid at the outlet of tanks/gi, 'Pompe contrôle qualité acide phosphorique sortie bacs')
      .replace(/Pump for the quality of sulfuric acid at the outlet of tanks/gi, 'Pompe contrôle qualité acide sulfurique sortie bacs')
      .replace(/Pump from/gi, 'Pompe de')
      .replace(/Pump/gi, 'Pompe')
      .replace(/Resistance/gi, 'Résistance chauffante')
      .replace(/RADAR BLUE WATER TANK/gi, 'Radar niveau eau bleue bac')
      .replace(/RADAR BLUE WATER/gi, 'Radar niveau eau bleue')
      .replace(/RADAR ORANGE WATER TANK/gi, 'Radar niveau eau orange bac')
      .replace(/RADAR ORANGE WATER/gi, 'Radar niveau eau orange')
      .replace(/RADAR RAW WATER/gi, 'Radar niveau eau brute')
      .replace(/RADAR/gi, 'Capteur niveau radar')
      .replace(/NEGATIVE PRESSURE BEFORE/gi, 'Dépression avant')
      .replace(/NEGATIVE PRESSURE/gi, 'Dépression')
      .replace(/CONDUCTIVITY SCRUBBER/gi, 'Conductivité scrubber')
      .replace(/PH SCRUBBER/gi, 'pH scrubber')
      .replace(/PUMP PRESSURE/gi, 'Pression pompe')
      .replace(/TEMPERATURE FAN/gi, 'Température ventilateur')
      .replace(/TEMPERATURE/gi, 'Température')
      .replace(/GAS FLOWMETER/gi, 'Débitmètre gaz')
      .replace(/HYDROFLUORIDE METER/gi, 'Analyseur fluorure d’hydrogène')
      .replace(/SWITCH/gi, 'Détecteur niveau')
      .replace(/PURGE/gi, 'Vanne purge')
      .replace(/LINK TO THE LAST GRANULATION PFD/gi, 'Lien PFD Granulation')
      .replace(/LINK TO GRANULATION POWERS/gi, 'Lien bilan puissances Granulation')
      .replace(/LINK TO THE LAST POWER INFO SOLUBILIZATION/gi, 'Lien bilan puissances Solubilization')
      .replace(/LINK TO THE LAST SOLUBILIZATION PFD/gi, 'Lien PFD Solubilization')
      .replace(/\bHopper\b/g, 'Trémie')
      .replace(/\bMotor\b/g, 'Moteur')
      .replace(/\bfrom\b/gi, 'de')
      .replace(/\bto\b/gi, 'vers')
      .replace(/\band\b/gi, 'et')
      .replace(/\boutput\b/gi, 'sortie')
      .trim();

    if (fr.toLowerCase() === en.toLowerCase()) return simpleBilingual(en);
    return `${fr} / ${en}`;
  }

  // Dernier filet : désignation purement anglaise -> "FR / EN"
  function simpleBilingual(en) {
    const fr = String(en)
      .replace(/^PH SCRUBBER\b/i, 'Mesure pH laveur')
      .replace(/^BIOLFACTIVE\b/i, 'Unité Biolfactive')
      .replace(/\bScrew feed mill\b/gi, 'Vis d’alimentation broyeur')
      .replace(/\bFAN\b/g, 'Ventilateur')
      .replace(/\bMill\b/gi, 'Broyeur')
      .replace(/\bTripper\b/gi, 'Tripper (chariot de déversement)')
      .replace(/\bStabilizer\b/gi, 'Stabilisateur')
      .replace(/\bReactor\b/gi, 'Réacteur')
      .replace(/\bAgitator\b/gi, 'Agitateur')
      .replace(/\bHopper\b/gi, 'Trémie')
      .replace(/\bSilo\b/g, 'Silo')
      .replace(/\.$/, '')
      .trim();
    const e = String(en).replace(/\.$/, '').trim();
    return fr.toLowerCase() === e.toLowerCase() ? e : `${fr} / ${e}`;
  }

  const SPANISH_RX = /(tolvas?|puertas?\s+finos|bandeja|cribado|revolver|arastre|giro|reparto|resistencia|mochila|quemador|cuadro de mantenimiento|dosificacion|granulador|no se instala|granulaci[oó]n|solubilizaci[oó]n|cepillo|alveolar dosificacion)/i;
  function needsTranslation(name) {
    const s = String(name || '');
    return !s.includes(' / ') || SPANISH_RX.test(s);
  }

  function inferVoltage(a) {
    if (a.class === 'Instrumentation') return '24 VDC / 4-20 mA';
    const p = Number(a.power) || 0;
    if (p >= 500) return '6000 V';
    if (p >= 200) return '690 V';
    if (p > 0) return '400 V';
    return '400 V';
  }

  // Standard 3-phase motor nominal current calculation: In = P(W) / (sqrt(3) * U * cosPhi * eta)
  function computeNominalCurrent(powerKw, voltageStr) {
    const p = Number(powerKw) || 0;
    if (p <= 0) return '';
    const vStr = String(voltageStr || '400 V');
    if (vStr.includes('24')) return '';
    const u = vStr.includes('6000') ? 6000 : vStr.includes('690') ? 690 : 400;
    const cosPhi = 0.85;
    const eta = p >= 75 ? 0.94 : p >= 15 ? 0.91 : 0.87;
    const i = (p * 1000) / (1.73205 * u * cosPhi * eta);
    return Math.round(i * 10) / 10;
  }

  function defaultComponents(a, nominalIn) {
    const t = (a.code || a.type || '').toUpperCase();
    if (a.class === 'Instrumentation') {
      return [
        { id: a.id + '-C1', type: 'Capteur / Transmetteur', name: a.name || a.tag, state: 'En service' },
        { id: a.id + '-C2', type: 'Câblage / Boîte de jonction', name: 'Boucle signal ' + a.tag, state: 'En service' }
      ];
    }
    if (['BC', 'SC', 'ML', 'RD', 'GR', 'DR', 'CL', 'CD', 'TP', 'TBC'].includes(t)) {
      return [
        { id: a.id + '-M', type: 'Moteur', name: 'Moteur principal ' + a.tag, power: a.power || '', nominalCurrent: nominalIn || '', state: 'En service' },
        { id: a.id + '-S', type: 'Sectionneur', name: 'Sectionneur local ' + a.tag, state: 'En service' },
        { id: a.id + '-AU', type: 'AU / AU câble', name: 'Arrêt d’urgence & câble ' + a.tag, state: 'En service' },
        { id: a.id + '-V', type: 'VFD / Démarreur', name: 'Variateur / Départ MCC ' + a.tag, state: 'En service' }
      ];
    }
    if (['VB', 'PL', 'DV', 'FN', 'PM', 'COMP', 'HP'].includes(t)) {
      return [
        { id: a.id + '-M', type: 'Moteur / Actionneur', name: 'Entraînement ' + a.tag, power: a.power || '', nominalCurrent: nominalIn || '', state: 'En service' },
        { id: a.id + '-S', type: 'Sectionneur', name: 'Sectionneur ' + a.tag, state: 'En service' }
      ];
    }
    return [
      { id: a.id + '-G', type: 'Ensemble principal', name: a.name || a.tag, state: 'En service' }
    ];
  }

  function inferCriticality(a) {
    const p = Number(a.power) || 0;
    const t = (a.code || '').toUpperCase();
    if (p >= 45 || ['GR', 'DR', 'CL', 'CD', 'BR', 'COMP', 'SE'].includes(t)) return 'A';
    if (p >= 11 || ['SC', 'ML', 'RD', 'FN', 'PM'].includes(t)) return 'B';
    return a.criticality || 'B';
  }

  function inferRoundDay(areaGrp, zone, tag) {
    const z = (zone || '').toLowerCase();
    const tg = (tag || '').toUpperCase();
    if (/^G_RD_(25|26|27|28|29|30)$/.test(tg)) return 'Mardi';
    if (z.includes('burner') || z.includes('mainprocess') || z.includes('final granulation') || z.includes('hopper 7')) return 'Lundi';
    if (z.includes('hopper') || z.includes('primary')) return 'Mardi';
    if (areaGrp === 'OSBL') return 'Mercredi';
    if (areaGrp === 'STA') return 'Jeudi';
    if (z.includes('secondary') || z.includes('bagfilter') || z.includes('filter') || z.includes('scrubber 4')) return 'Vendredi';
    if (areaGrp === 'SOL') return 'Samedi';
    return 'Lundi';
  }

  const SUPPLEMENTAL_ASSETS = [
    { id: 'INF-HP7', tag: 'G_HP_7', area: 'G', areaGroup: 'GRA', code: 'HP', type: 'Hopper / Pesage', dato: 'HP7', power: 7.5, name: 'Trémie 7 (périmètre à confirmer vs HP1–6) / Hopper 7 (scope to confirm vs HP1–6)', zone: 'Hopper 7', class: 'Equipment', state: 'En service', criticality: 'B', provisional: true, roundDay: 'Lundi' },
    { id: 'INF-CMP1', tag: 'COMP-01', area: 'ALL', areaGroup: 'SITE', code: 'COMP', type: 'Compresseur air comprimé', dato: '1', power: 110, name: 'Compresseur air comprimé N°1 / Air Compressor #1', zone: 'Zone Compresseur', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Quotidien' },
    { id: 'INF-CMP2', tag: 'COMP-02', area: 'ALL', areaGroup: 'SITE', code: 'COMP', type: 'Compresseur air comprimé', dato: '2', power: 110, name: 'Compresseur air comprimé N°2 / Air Compressor #2', zone: 'Zone Compresseur', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Quotidien' },
    { id: 'INF-CMP3', tag: 'COMP-03', area: 'ALL', areaGroup: 'SITE', code: 'COMP', type: 'Compresseur air comprimé', dato: '3', power: 110, name: 'Compresseur air comprimé N°3 / Air Compressor #3', zone: 'Zone Compresseur', class: 'Equipment', state: 'En réserve', criticality: 'A', roundDay: 'Quotidien' },
    { id: 'INF-SE-GRA', tag: 'SE-GRA-MCC', area: 'G', areaGroup: 'GRA', code: 'SE', type: 'Salle électrique BT/MCC/VFD', dato: 'GRA', power: '', name: 'Salle électrique Granulation (BT/MCC/VFD/MT) / Granulation Electrical Room', zone: 'Salle électrique Granulation', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Lundi / Jeudi' },
    { id: 'INF-SE-STA', tag: 'SE-STA-MCC', area: 'T', areaGroup: 'STA', code: 'SE', type: 'Salle électrique BT/MCC/VFD', dato: 'STA', power: '', name: 'Salle électrique Stabilizer (BT/MCC/VFD) / Stabilizer Electrical Room', zone: 'Salle électrique Stabilizer', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Mardi / Vendredi' },
    { id: 'INF-SE-SOL', tag: 'SE-SOL-MCC', area: 'S', areaGroup: 'SOL', code: 'SE', type: 'Salle électrique BT/MCC/VFD', dato: 'SOL', power: '', name: 'Salle électrique Solubilization (BT/MCC/VFD) / Solubilization Electrical Room', zone: 'Salle électrique Solubilization', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Mercredi / Samedi' },
    { id: 'INF-HVAC-GRA', tag: 'HVAC-GRA-AC1-2', area: 'G', areaGroup: 'GRA', code: 'HVAC', type: 'HVAC Salle électrique', dato: 'AC1-2', power: 15, name: 'HVAC Granulation (AC1 / AC2) / Granulation Electrical Room HVAC', zone: 'HVAC Granulation', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Lundi / Jeudi' },
    { id: 'INF-HVAC-STA', tag: 'HVAC-STA-AC3-4', area: 'T', areaGroup: 'STA', code: 'HVAC', type: 'HVAC Salle électrique', dato: 'AC3-4', power: 15, name: 'HVAC Stabilizer (AC3 / AC4) / Stabilizer Electrical Room HVAC', zone: 'HVAC Stabilizer', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Mardi / Vendredi' },
    { id: 'INF-HVAC-SOL', tag: 'HVAC-SOL-AC5-6', area: 'S', areaGroup: 'SOL', code: 'HVAC', type: 'HVAC Salle électrique', dato: 'AC5-6', power: 15, name: 'HVAC Solubilization (AC5 / AC6) / Solubilization Electrical Room HVAC', zone: 'HVAC Solubilization', class: 'Equipment', state: 'En service', criticality: 'A', roundDay: 'Mercredi / Samedi' }
  ];

  function enrichAssets(rawAssets, skipSupplemental = false) {
    const list = (rawAssets || [])
      .filter(a => !isRemovedBrush(a))
      .map((a, idx) => {
        const zone = inferZone(a);
        const grp = a.areaGroup ? areaGroup(a.areaGroup) : areaGroup(a.area);
        const crit = inferCriticality(a);
        const voltage = a.specs?.voltage || a.voltage || inferVoltage(a);
        const nominalCurrent = (a.nominalCurrent !== undefined && a.nominalCurrent !== '')
          ? a.nominalCurrent
          : computeNominalCurrent(a.power, voltage);
        const bilingual = translateToBilingual(a.name, a);
        return {
          ...a,
          name: bilingual,
          mp2Code: a.mp2Code || a.id,
          areaGroup: grp,
          areaLabel: AREA_LABELS[grp] || AREA_LABELS[a.area] || grp,
          zone,
          criticality: crit,
          voltage,
          nominalCurrent,
          team: a.team || (a.class === 'Instrumentation' ? 'Équipe Instrumentation / Instrumentation Team' : 'Équipe Électricité A / Electrical Team A'),
          hoursRun: a.hoursRun ?? (1200 + (idx * 37) % 4500),
          roundDay: a.roundDay || inferRoundDay(grp, zone, a.tag),
          components: a.components && a.components.length ? a.components : defaultComponents(a, nominalCurrent),
          specs: {
            voltage,
            nominalCurrent,
            ip: a.specs?.ip || (a.class === 'Instrumentation' ? 'IP67' : 'IP55'),
            manufacturer: a.specs?.manufacturer || (a.class === 'Instrumentation' ? 'Endress+Hauser / Siemens' : 'ABB / WEG / Siemens')
          }
        };
      });

    if (!skipSupplemental) {
      const tags = new Set(list.map(x => x.tag));
      SUPPLEMENTAL_ASSETS.forEach(s => {
        if (!tags.has(s.tag)) {
          const voltage = inferVoltage(s);
          const nominalCurrent = computeNominalCurrent(s.power, voltage);
          list.push({
            ...s,
            mp2Code: s.id,
            areaLabel: AREA_LABELS[s.areaGroup] || s.areaGroup,
            voltage,
            nominalCurrent,
            team: 'Équipe Électricité B / Electrical Team B',
            hoursRun: 2400,
            components: defaultComponents(s, nominalCurrent),
            specs: { voltage, nominalCurrent, ip: 'IP54', manufacturer: 'Site TSP3' }
          });
        }
      });
    }
    return list;
  }

  function buildAreasRegistry(assets, existingAreas) {
    const map = new Map();
    (existingAreas && existingAreas.length ? existingAreas : DEFAULT_AREAS).forEach(ar => {
      map.set(ar.code, { code: ar.code, name: ar.name, subareas: new Set(ar.subareas || []) });
    });
    (assets || []).forEach(a => {
      const code = a.areaGroup || areaGroup(a.area);
      if (!map.has(code)) {
        map.set(code, { code, name: code, subareas: new Set() });
      }
      if (a.zone) map.get(code).subareas.add(a.zone);
    });
    return [...map.values()].map(x => ({
      code: x.code,
      name: x.name,
      subareas: [...x.subareas].sort()
    }));
  }

  const SUNDAY_BLOCKS = [
    { id: 'BLK-SUN-1', day: 6, slot: 'S1', type: 'Inspection', kind: 'recurring', area: 'GRA', title: 'Inspection salles électriques (GRA / STA / SOL)', zones: ['Salle électrique Granulation', 'Salle électrique Stabilizer', 'Salle électrique Solubilization'], tagPattern: 'SE-GRA|SE-STA|SE-SOL', scopes: ['MCC / BT', 'VFD', 'Température / Propreté', 'Alarmes'], trade: 'Électricité', team: '', hours: 2, periodicity: 'Hebdomadaire (Dim)', loto: false, active: true, notes: 'Inspection visuelle sans ouverture sous tension.' },
    { id: 'BLK-SUN-2', day: 6, slot: 'S1', type: 'Inspection', kind: 'recurring', area: 'GRA', title: 'Inspection HVAC salles électriques', zones: ['HVAC Granulation', 'HVAC Stabilizer', 'HVAC Solubilization'], tagPattern: 'HVAC-GRA|HVAC-STA|HVAC-SOL', scopes: ['HVAC-AC 1–6', 'Filtres', 'Consigne T°'], trade: 'Électricité', team: '', hours: 1.5, periodicity: 'Hebdomadaire (Dim)', loto: false, active: true, notes: '' },
    { id: 'BLK-SUN-3', day: 6, slot: 'S2', type: 'Inspection', kind: 'zone', area: 'GRA', title: 'Ronde convoyeurs & moteurs Granulation', zones: [], tagPattern: 'G_BC_', scopes: ['Moteurs', 'Sectionneurs', 'AU / AU câble', 'Instruments'], trade: 'Électricité & Instrumentation', team: '', hours: 3, periodicity: 'Hebdomadaire (Dim)', loto: false, active: true, notes: 'Inspection visuelle en marche.' },
    { id: 'BLK-SUN-4', day: 6, slot: 'S2', type: 'Inspection', kind: 'recurring', area: 'SITE', title: 'Zone Compresseur', zones: ['Zone Compresseur'], tagPattern: 'COMP-', scopes: ['Pression', 'Température', 'Courant / Alarmes', 'Purge / Fuites'], trade: 'Électricité', team: '', hours: 1, periodicity: 'Quotidienne', loto: false, active: true, notes: '' },
    { id: 'BLK-SUN-5', day: 6, slot: 'S3', type: 'Inspection', kind: 'zone', area: 'STA', title: 'Ronde de nuit Stabilizer & Solubilization (convoyeurs)', zones: [], tagPattern: 'T_BC_|S_BC_', scopes: ['Moteurs', 'Échauffements', 'Bruits / Vibrations', 'AU'], trade: 'Électricité', team: '', hours: 2.5, periodicity: 'Hebdomadaire (Dim)', loto: false, active: true, notes: '' }
  ];
  function normalizeBlock(b) {
    b.slot = b.slot || 'NORMAL';
    b.type = b.type || 'Préventif';
    if (!Array.isArray(b.techs)) b.techs = Array.isArray(b.extraTechs) ? b.extraTechs : (b.tech ? [b.tech] : []);
    if (!Array.isArray(b.equipTags)) b.equipTags = [];
    delete b.tech; delete b.extraTechs;
    return b;
  }

  // Toutes les installations du scrubber de Granulation -> sous-zone « Scrubber Granulation »
  function fixScrubberGranulation(assets) {
    let n = 0;
    assets.forEach(a => {
      const z = a.zone || '';
      if (a.areaGroup === 'GRA' && (/^Scrubbers? ?4$/i.test(z) || /^Scrubber Granulation$/i.test(z) || /\bG[-_]SB[-_]/i.test(`${a.tag} ${a.name}`))) {
        if (a.zone !== 'Scrubber Granulation') { a.zone = 'Scrubber Granulation'; n++; }
      }
    });
    return n;
  }

  const DEFAULT_CREW_NAMES = { A: 'Shift 1', B: 'Shift 2', C: 'Shift 3', D: 'Shift 4' };
  // Familles d'instruments de débit (FE élément de débit, FA débitmètre gaz, FT/FIT/FQ/FI/FIC transmetteurs)
  const FLOW_FAMILIES = ['FE', 'FA', 'FT', 'FIT', 'FQ', 'FI', 'FIC'];

  const DAYS = [
    { idx: 0, fr: 'Lundi', en: 'Monday', short: 'Lun' },
    { idx: 1, fr: 'Mardi', en: 'Tuesday', short: 'Mar' },
    { idx: 2, fr: 'Mercredi', en: 'Wednesday', short: 'Mer' },
    { idx: 3, fr: 'Jeudi', en: 'Thursday', short: 'Jeu' },
    { idx: 4, fr: 'Vendredi', en: 'Friday', short: 'Ven' },
    { idx: 5, fr: 'Samedi', en: 'Saturday', short: 'Sam' },
    { idx: 6, fr: 'Dimanche', en: 'Sunday', short: 'Dim' }
  ];

  // ---- Créneaux de travail ----
  // Normal : Lun–Ven 08h–13h + 14h–17h (8 h) · Sam 08h–12h (4 h) · Dim repos
  // Shifts 3×8 en rotation (4 équipes A–D pour 3 postes) : 06h–14h · 14h–22h · 22h–06h
  const SLOTS = [
    { id: 'NORMAL', label: 'Normal', short: 'Normal', time: 'Lun–Ven 08h–13h & 14h–17h · Sam 08h–12h' },
    { id: 'S1', label: 'Poste 1', short: 'P1', time: '06h–14h' },
    { id: 'S2', label: 'Poste 2', short: 'P2', time: '14h–22h' },
    { id: 'S3', label: 'Poste 3', short: 'P3', time: '22h–06h' }
  ];
  const NORMAL_HOURS = [8, 8, 8, 8, 8, 4, 0];
  const NORMAL_TIMES = ['08h–13h · 14h–17h', '08h–13h · 14h–17h', '08h–13h · 14h–17h', '08h–13h · 14h–17h', '08h–13h · 14h–17h', '08h–12h', 'Repos'];
  const SHIFT_TEAMS = ['A', 'B', 'C', 'D'];
  // Rotation 2-2-2-2 : 2 jours S1, 2 jours S2, 2 jours S3, 2 jours repos ; équipes décalées de 2 jours
  const DEFAULT_ROTATION = { anchor: '', pattern: ['S1', 'S1', 'S2', 'S2', 'S3', 'S3', 'R', 'R'], offsets: { A: 0, B: 2, C: 4, D: 6 } };
  const PLAN_TYPES = ['Préventif', 'Correctif', 'Routine', 'Inspection'];

  // User's exact weekly plan (from prompt + uploaded image)
  const USER_WEEKLY_MATRIX = [
    // LUNDI
    {
      id: 'BLK-MON-1', day: 0, kind: 'zone', area: 'GRA',
      title: 'Burner (Instrum / Électr)',
      zones: ['Burner'],
      tagPattern: 'G_BR_|G_FN_BR|G_RE_|G_DR_|G_CL_|G_PM_1[2-9]',
      scopes: ['Instruments', 'Brûleurs', 'Ventilateurs brûleurs', 'Résistances', 'DR1/DR2 & CL1/CL2', 'SCADA'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A',
      hours: 2.0, periodicity: 'Hebdomadaire (Lundi)', loto: true, active: true,
      notes: 'Contrôle circuits électriques et instrumentation brûleurs, ventilateurs, résistances et moteurs DR1/DR2 & CL1/CL2.'
    },
    {
      id: 'BLK-MON-2', day: 0, kind: 'zone', area: 'GRA',
      title: 'Zone Granulation',
      zones: ['MainProcess'],
      tagPattern: 'G_GR_|G_BC_([3-8]|10|12)|G_BC_1\\.|G_BC_2\\.|G_BC_9|G_BC_11|G_BC_13',
      scopes: ['Moteurs', 'Sectionneurs', 'VFD', 'AU / AU câble', 'Capteurs', 'SCADA'],
      trade: 'Électricité', team: 'Équipe Électricité A / Electrical Team A',
      hours: 2.0, periodicity: 'Hebdomadaire (Lundi)', loto: true, active: true,
      notes: 'Granulateur G_GR_1, convoyeurs BC3–BC8, BC10, BC12 (brosses CA non installées exclues).'
    },
    {
      id: 'BLK-MON-3', day: 0, kind: 'zone', area: 'GRA',
      title: 'Zone Conditionneur',
      zones: ['Final Granulation'],
      tagPattern: 'G_CD_1|G_BC_(2[2-7]|3[3-9]|40)|G_PM_(9|10|11)',
      scopes: ['Moteurs', 'VFD', 'Pompes fuel/paraffine', 'Vannes / YV', 'Capteurs'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Instrumentation / Instrumentation Team',
      hours: 1.5, periodicity: 'Hebdomadaire (Lundi)', loto: true, active: true,
      notes: 'Conditionneur G_CD_1, convoyeurs BC22–27, BC35–40, pompes G_PM_9–11 (DR2/CL2 couverts au bloc Burner).'
    },
    {
      id: 'BLK-MON-4', day: 0, kind: 'zone', area: 'GRA',
      title: 'HP7 (Hopper 7)',
      zones: ['Hopper 7'],
      tagPattern: 'G_HP_7',
      scopes: ['Pesage / DISOBOX', 'Vibreur', 'Convoyeur', 'À confirmer'],
      trade: 'Instrumentation', team: 'Équipe Instrumentation / Instrumentation Team',
      hours: 0.5, periodicity: 'Hebdomadaire (Lundi)', loto: false, active: true, warning: true,
      notes: 'Hopper 7 inclus provisoirement — confirmer périmètre exact avec le référentiel terrain.'
    },
    {
      id: 'BLK-MON-5', day: 0, kind: 'recurring', area: 'SITE',
      title: 'Zone Compresseur',
      zones: ['Zone Compresseur'],
      tagPattern: 'COMP-',
      scopes: ['Pression', 'Température', 'Courant / Alarmes', 'Purge / Fuites'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Quotidienne (Lun–Sam)', loto: false, active: true,
      notes: 'Contrôle quotidien compresseurs 1–3 (NR01).'
    },
    {
      id: 'BLK-MON-6', day: 0, kind: 'recurring', area: 'GRA',
      title: 'Salle électrique Granulation',
      zones: ['Salle électrique Granulation'],
      tagPattern: 'SE-GRA',
      scopes: ['MCC / BT', 'VFD', 'Ventilation', 'Température / Propreté'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Bi-hebdo (Lun & Jeu)', loto: false, active: true,
      notes: 'Contrôle salle électrique Granulation sans ouverture sous tension.'
    },
    {
      id: 'BLK-MON-7', day: 0, kind: 'recurring', area: 'GRA',
      title: 'HVAC Granulation',
      zones: ['HVAC Granulation'],
      tagPattern: 'HVAC-GRA',
      scopes: ['HVAC-AC 1–2', 'Filtres', 'Débit air', 'Consigne T°'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.5, periodicity: 'Bi-hebdo (Lun & Jeu)', loto: false, active: true,
      notes: 'Inspection HVAC salle électrique Granulation.'
    },

    // MARDI
    {
      id: 'BLK-TUE-1', day: 1, kind: 'zone', area: 'GRA',
      title: 'Primary (crible, vibrator, PL, molino, conveyor, instrum, caméra, sectionneur, AU, AU câble)',
      zones: ['PrimaryScreening', 'Primary Mills', 'Primary Recycle'],
      tagPattern: 'G_SC_[1-8]$|G_PL_[1-8]$|G_VB_SC[1-8]|G_ML_[1-8]\\.|G_BC_1[3-9]|G_BC_4[1-6]|G_DV_[1-3]$|G_RD_2[1-4]$',
      scopes: ['Moteurs crible', 'Vibrateurs', 'PL', 'Molinos', 'Convoyeurs', 'Instruments', 'Caméras', 'Sectionneurs', 'AU & AU câble'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A',
      hours: 4.0, periodicity: 'Hebdomadaire (Mardi)', loto: true, active: true,
      notes: 'Couverture complète Primary Screening (Screens 1–8, PL1–8, ML1–8, vibrateurs, convoyeurs, caméras, sectionneurs, AU, AU câble).'
    },
    {
      id: 'BLK-TUE-2', day: 1, kind: 'zone', area: 'GRA',
      title: 'Hopper area & Redlers 25–30',
      zones: ['Hoppers'],
      tagPattern: 'G_BC_HP|G_VB_HP|G_RD_2[5-9]|G_RD_30',
      scopes: ['Hoppers 1–6', 'DISOBOX / Pesage', 'Vibreurs', 'Redlers RD25–30', 'Moteurs & AU'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Instrumentation / Instrumentation Team',
      hours: 2.0, periodicity: 'Hebdomadaire (Mardi)', loto: true, active: true,
      notes: 'Zone trémies Hoppers 1–6 + Redlers RD25–RD30 (contrôle moteurs, sectionneurs, capteurs de rotation, pesage).'
    },
    {
      id: 'BLK-TUE-3', day: 1, kind: 'recurring', area: 'SITE',
      title: 'Zone Compresseur',
      zones: ['Zone Compresseur'],
      tagPattern: 'COMP-',
      scopes: ['Pression', 'Température', 'Courant / Alarmes', 'Purge'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Quotidienne (Lun–Sam)', loto: false, active: true,
      notes: 'Contrôle quotidien compresseurs 1–3.'
    },
    {
      id: 'BLK-TUE-4', day: 1, kind: 'recurring', area: 'STA',
      title: 'Salle électrique Stabilizer',
      zones: ['Salle électrique Stabilizer'],
      tagPattern: 'SE-STA',
      scopes: ['MCC / BT', 'VFD', 'Ventilation', 'Température'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Bi-hebdo (Mar & Ven)', loto: false, active: true,
      notes: 'Contrôle salle électrique Stabilizer.'
    },
    {
      id: 'BLK-TUE-5', day: 1, kind: 'recurring', area: 'STA',
      title: 'HVAC Stabilizer',
      zones: ['HVAC Stabilizer'],
      tagPattern: 'HVAC-STA',
      scopes: ['HVAC-AC 3–4', 'Filtres', 'Consigne T°'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.5, periodicity: 'Bi-hebdo (Mar & Ven)', loto: false, active: true,
      notes: 'Inspection HVAC salle électrique Stabilizer.'
    },

    // MERCREDI
    {
      id: 'BLK-WED-1', day: 2, kind: 'zone', area: 'OSBL',
      title: 'OSBL (Fuel, Paraffine, Eau potable, Chaudière, Acides, Storm/Raw water)',
      zones: ['Fuel', 'Paraffin', 'Potable water', 'AcidsDosification', 'Storm water', 'Raw water', 'Sosa', 'Additive Mixed'],
      tagPattern: '^U_|^Q_',
      scopes: ['Pompes & Moteurs', 'Cuves & Niveaux', 'Vannes / Actuateurs', 'Instrumentation', 'Armoires locales', 'EPI chimique'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A',
      hours: 5.5, periodicity: 'Hebdomadaire (Mercredi)', loto: true, active: true,
      notes: 'Contrôle visuel externe et signaux SCADA OSBL. Aucune entrée en cuve sans permis dédié.'
    },
    {
      id: 'BLK-WED-2', day: 2, kind: 'recurring', area: 'SITE',
      title: 'Zone Compresseur',
      zones: ['Zone Compresseur'],
      tagPattern: 'COMP-',
      scopes: ['Pression', 'Température', 'Courant / Alarmes'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Quotidienne (Lun–Sam)', loto: false, active: true,
      notes: 'Contrôle quotidien compresseurs 1–3.'
    },
    {
      id: 'BLK-WED-3', day: 2, kind: 'recurring', area: 'SOL',
      title: 'Salle électrique Solubilization',
      zones: ['Salle électrique Solubilization'],
      tagPattern: 'SE-SOL',
      scopes: ['MCC / BT', 'VFD', 'Ventilation', 'Alarmes'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Bi-hebdo (Mer & Sam)', loto: false, active: true,
      notes: 'Contrôle salle électrique Solubilization.'
    },
    {
      id: 'BLK-WED-4', day: 2, kind: 'recurring', area: 'SOL',
      title: 'HVAC Solubilization',
      zones: ['HVAC Solubilization'],
      tagPattern: 'HVAC-SOL',
      scopes: ['HVAC-AC 5–6', 'Filtres', 'Consigne T°'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.5, periodicity: 'Bi-hebdo (Mer & Sam)', loto: false, active: true,
      notes: 'Inspection HVAC salle électrique Solubilization.'
    },

    // JEUDI
    {
      id: 'BLK-THU-1', day: 3, kind: 'zone', area: 'STA',
      title: 'Stabilizer (Trippers 1–3, Mobile stabilizer, Convoyeurs, Hopper)',
      zones: ['Stabilizer'],
      tagPattern: '^T_',
      scopes: ['Trippers 1–3', 'Guidage câbles', 'Fins de course', 'Mobile stabilizer', 'Moteurs & AU'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A',
      hours: 5.5, periodicity: 'Hebdomadaire (Jeudi)', loto: true, active: true,
      notes: 'Inspection complète Stabilizer : Trippers T_TP_1–3, convoyeurs télescopiques T_TBC, T_BC, mobile stabilizer.'
    },
    {
      id: 'BLK-THU-2', day: 3, kind: 'recurring', area: 'SITE',
      title: 'Zone Compresseur',
      zones: ['Zone Compresseur'],
      tagPattern: 'COMP-',
      scopes: ['Pression', 'Température', 'Courant / Alarmes'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Quotidienne (Lun–Sam)', loto: false, active: true,
      notes: 'Contrôle quotidien compresseurs 1–3.'
    },
    {
      id: 'BLK-THU-3', day: 3, kind: 'recurring', area: 'GRA',
      title: 'Salle électrique Granulation',
      zones: ['Salle électrique Granulation'],
      tagPattern: 'SE-GRA',
      scopes: ['MCC / BT', 'VFD', 'Ventilation', 'Température'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Bi-hebdo (Lun & Jeu)', loto: false, active: true,
      notes: 'Contrôle salle électrique Granulation.'
    },
    {
      id: 'BLK-THU-4', day: 3, kind: 'recurring', area: 'GRA',
      title: 'HVAC Granulation',
      zones: ['HVAC Granulation'],
      tagPattern: 'HVAC-GRA',
      scopes: ['HVAC-AC 1–2', 'Filtres', 'Consigne T°'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.5, periodicity: 'Bi-hebdo (Lun & Jeu)', loto: false, active: true,
      notes: 'Inspection HVAC Granulation.'
    },

    // VENDREDI
    {
      id: 'BLK-FRI-1', day: 4, kind: 'zone', area: 'GRA',
      title: 'Secondary (crible, molino, conveyor, instrum, caméra, sectionneur, AU, AU câble)',
      zones: ['SecondaryScreening', 'Secondary Mills', 'Secondary Recycle'],
      tagPattern: 'G_SC_(9|1[0-6])|G_PL_(9|1[0-6])|G_ML_(9|1[0-6])\\.|G_VB_S|G_BC_(2[89]|3[0-4]|4[7-9]|5[0-6])|G_DV_(4|5|6|1[2-5])',
      scopes: ['Moteurs crible', 'Molinos', 'Convoyeurs', 'Instruments', 'Caméras', 'Sectionneurs', 'AU & AU câble'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A',
      hours: 3.5, periodicity: 'Hebdomadaire (Vendredi)', loto: true, active: true,
      notes: 'Couverture Secondary Screening (Screens 9–16, PL9–16, ML9–16, convoyeurs, caméras, sectionneurs, AU, AU câble).'
    },
    {
      id: 'BLK-FRI-2', day: 4, kind: 'zone', area: 'GRA',
      title: 'Filtres & FAN (Filters 1–20, RD1–20, FAN1–16, Scrubber Granulation)',
      zones: ['BagFilters', 'Filter Recycle', 'Scrubber Granulation'],
      tagPattern: 'G_FT_|G_FN_|G_RD_([1-9]|1[0-9]|20)$',
      scopes: ['Filtres 1–20', 'Redlers RD1–20', 'Ventilateurs FAN', 'VFD & Nettoyage', 'Capteurs ΔP'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 2.5, periodicity: 'Hebdomadaire (Vendredi)', loto: true, active: true,
      notes: 'Filtres à manches, redlers RD1–20, ventilateurs FAN (confirmer FAN1–10 vs 1–16 et propriété BC56).'
    },
    {
      id: 'BLK-FRI-3', day: 4, kind: 'recurring', area: 'SITE',
      title: 'Zone Compresseur',
      zones: ['Zone Compresseur'],
      tagPattern: 'COMP-',
      scopes: ['Pression', 'Température', 'Courant / Alarmes'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Quotidienne (Lun–Sam)', loto: false, active: true,
      notes: 'Contrôle quotidien compresseurs 1–3.'
    },
    {
      id: 'BLK-FRI-4', day: 4, kind: 'recurring', area: 'STA',
      title: 'Salle électrique Stabilizer',
      zones: ['Salle électrique Stabilizer'],
      tagPattern: 'SE-STA',
      scopes: ['MCC / BT', 'VFD', 'Ventilation'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Bi-hebdo (Mar & Ven)', loto: false, active: true,
      notes: 'Contrôle salle électrique Stabilizer.'
    },
    {
      id: 'BLK-FRI-5', day: 4, kind: 'recurring', area: 'STA',
      title: 'HVAC Stabilizer',
      zones: ['HVAC Stabilizer'],
      tagPattern: 'HVAC-STA',
      scopes: ['HVAC-AC 3–4', 'Filtres', 'Consigne T°'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.5, periodicity: 'Bi-hebdo (Mar & Ven)', loto: false, active: true,
      notes: 'Inspection HVAC Stabilizer.'
    },

    // SAMEDI
    {
      id: 'BLK-SAT-1', day: 5, kind: 'zone', area: 'SOL',
      title: 'Solubilization All (Scrubbers 1–3, Reactors 1–2, Mills, Rock & Silos)',
      zones: ['Scrubber1', 'Scrubber2', 'Scrubber3', 'Scrubbers', 'Reactor 1', 'Reactor 2', 'Rock', 'Rock Dust', 'RockMill1', 'RockMill2', 'Mantenimiento', 'Solubilization'],
      tagPattern: '^S_',
      scopes: ['Scrubbers 1–3', 'Réacteurs 1 & 2', 'Mills S_ML_1/2', 'Pompes & Vannes', 'Instrumentation', 'Moteurs & AU'],
      trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A',
      hours: 5.5, periodicity: 'Hebdomadaire (Samedi)', loto: true, active: true,
      notes: 'Solubilization complète + revue hebdomadaire / préparation semaine suivante.'
    },
    {
      id: 'BLK-SAT-2', day: 5, kind: 'recurring', area: 'SITE',
      title: 'Zone Compresseur',
      zones: ['Zone Compresseur'],
      tagPattern: 'COMP-',
      scopes: ['Pression', 'Température', 'Courant / Alarmes'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Quotidienne (Lun–Sam)', loto: false, active: true,
      notes: 'Contrôle quotidien compresseurs 1–3.'
    },
    {
      id: 'BLK-SAT-3', day: 5, kind: 'recurring', area: 'SOL',
      title: 'Salle électrique Solubilization',
      zones: ['Salle électrique Solubilization'],
      tagPattern: 'SE-SOL',
      scopes: ['MCC / BT', 'VFD', 'Ventilation'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.75, periodicity: 'Bi-hebdo (Mer & Sam)', loto: false, active: true,
      notes: 'Contrôle salle électrique Solubilization.'
    },
    {
      id: 'BLK-SAT-4', day: 5, kind: 'recurring', area: 'SOL',
      title: 'HVAC Solubilization',
      zones: ['HVAC Solubilization'],
      tagPattern: 'HVAC-SOL',
      scopes: ['HVAC-AC 5–6', 'Filtres', 'Consigne T°'],
      trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B',
      hours: 0.5, periodicity: 'Bi-hebdo (Mer & Sam)', loto: false, active: true,
      notes: 'Inspection HVAC Solubilization.'
    }
  ];

  // Draft from TSP3_Weekly_Maintenance_Plan_Week1.xlsm
  const XLSM_DRAFT_MATRIX = [
    { id: 'XL-W01', day: 0, kind: 'zone', area: 'GRA', title: 'W01 · Burner areas; Dryer 1 & 2; Cooler 1 & 2', zones: ['Burner'], tagPattern: 'G_BR_|G_DR_|G_CL_', scopes: ['Brûleurs', 'DR1/DR2', 'CL1/CL2', 'SCADA'], trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A', hours: 2.0, periodicity: 'Hebdomadaire (Lundi)', loto: true, active: true, notes: 'Draft XLSM W01' },
    { id: 'XL-W02', day: 0, kind: 'zone', area: 'GRA', title: 'W02 · Granulation: BC3–BC8, BC10, BC12, Granulator', zones: ['MainProcess'], tagPattern: 'G_GR_|G_BC_[3-8]|G_BC_10|G_BC_12', scopes: ['Moteurs', 'VFD', 'AU'], trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A', hours: 3.0, periodicity: 'Hebdomadaire (Lundi)', loto: true, active: true, notes: 'Draft XLSM W02' },
    { id: 'XL-W03', day: 0, kind: 'zone', area: 'GRA', title: 'W03 · Conditioner: G_CD_1, BC22–27, BC35–40', zones: ['Final Granulation'], tagPattern: 'G_CD_|G_BC_(2[2-7]|3[5-8]|40)', scopes: ['Moteurs', 'Capteurs', 'Vannes'], trade: 'Électricité & Instrumentation', team: 'Équipe Instrumentation / Instrumentation Team', hours: 2.5, periodicity: 'Hebdomadaire (Lundi)', loto: true, active: true, notes: 'Draft XLSM W03' },
    { id: 'XL-W04', day: 1, kind: 'zone', area: 'GRA', title: 'W04 · Hoppers 1–7; weighing hoppers; BC1 & BC2', zones: ['Hoppers', 'Hopper 7'], tagPattern: 'G_BC_HP|G_VB_HP|G_HP_7', scopes: ['DISOBOX', 'Pesage', 'Vibreurs'], trade: 'Instrumentation', team: 'Équipe Instrumentation / Instrumentation Team', hours: 2.0, periodicity: 'Hebdomadaire (Mardi)', loto: true, active: true, notes: 'Draft XLSM W04' },
    { id: 'XL-W05', day: 1, kind: 'zone', area: 'GRA', title: 'W05 · Primary screening: SC1–8, PL1–8, ML1–8, RD21–25', zones: ['PrimaryScreening', 'Primary Mills', 'Primary Recycle'], tagPattern: 'G_SC_[1-8]$|G_ML_[1-8]|G_RD_2[1-5]', scopes: ['Moteurs', 'Caméras', 'AU', 'Thermographie'], trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A', hours: 5.5, periodicity: 'Hebdomadaire (Mardi)', loto: true, active: true, notes: 'Draft XLSM W05' },
    { id: 'XL-W06', day: 2, kind: 'zone', area: 'GRA', title: 'W06 · Secondary screening: SC9–16, PL9–16, ML9–16, RD26–31', zones: ['SecondaryScreening', 'Secondary Mills', 'Secondary Recycle'], tagPattern: 'G_SC_(9|1[0-6])|G_ML_(9|1[0-6])|G_RD_(2[6-9]|3[01])', scopes: ['Moteurs', 'Caméras', 'AU'], trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A', hours: 4.5, periodicity: 'Hebdomadaire (Mercredi)', loto: true, active: true, notes: 'Draft XLSM W06' },
    { id: 'XL-W07', day: 2, kind: 'zone', area: 'GRA', title: 'W07 · Filters 1–20; RD1–20; FAN1–16; BC9–12', zones: ['BagFilters', 'Filter Recycle'], tagPattern: 'G_FT_|G_FN_|G_RD_([1-9]|1[0-9]|20)$', scopes: ['Filtres', 'FAN', 'VFD'], trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B', hours: 3.5, periodicity: 'Hebdomadaire (Mercredi)', loto: true, active: true, notes: 'Draft XLSM W07' },
    { id: 'XL-W08', day: 3, kind: 'zone', area: 'OSBL', title: 'W08 · OSBL Fuel & Paraffin tanks', zones: ['Fuel', 'Paraffin'], tagPattern: '^U_', scopes: ['Pompes', 'Niveaux', 'Vannes'], trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A', hours: 3.5, periodicity: 'Hebdomadaire (Jeudi)', loto: true, active: true, notes: 'Draft XLSM W08' },
    { id: 'XL-W09', day: 3, kind: 'zone', area: 'OSBL', title: 'W09 · OSBL Potable water, Boiler, Phosphoric & Sulfuric acid', zones: ['Potable water', 'AcidsDosification', 'Raw water', 'Storm water'], tagPattern: '^Q_|^U_', scopes: ['Pompes', 'Instrumentation', 'EPI chimique'], trade: 'Électricité & Instrumentation', team: 'Équipe Instrumentation / Instrumentation Team', hours: 4.5, periodicity: 'Hebdomadaire (Jeudi)', loto: true, active: true, notes: 'Draft XLSM W09' },
    { id: 'XL-W10', day: 4, kind: 'zone', area: 'SOL', title: 'W10 · SOL Scrubbers 1–3', zones: ['Scrubber1', 'Scrubber2', 'Scrubber3', 'Scrubbers'], tagPattern: '^S_SB|^S_DC|^S_PM', scopes: ['Pompes', 'Capteurs', 'Vannes'], trade: 'Électricité & Instrumentation', team: 'Équipe Électricité A / Electrical Team A', hours: 2.5, periodicity: 'Hebdomadaire (Vendredi)', loto: true, active: true, notes: 'Draft XLSM W10' },
    { id: 'XL-W11', day: 4, kind: 'zone', area: 'SOL', title: 'W11 · SOL Reactor 1 & 2 + feeding', zones: ['Reactor 1', 'Reactor 2'], tagPattern: '^S_', scopes: ['Feeders', 'Capteurs', 'SCADA'], trade: 'Électricité & Instrumentation', team: 'Équipe Instrumentation / Instrumentation Team', hours: 3.0, periodicity: 'Hebdomadaire (Vendredi)', loto: true, active: true, notes: 'Draft XLSM W11' },
    { id: 'XL-W12', day: 4, kind: 'zone', area: 'SOL', title: 'W12 · SOL Mills 1 & 2 (S_ML_1, S_ML_2)', zones: ['RockMill1', 'RockMill2'], tagPattern: 'S_ML_|S_RM_', scopes: ['Moteurs', 'VFD', 'Température'], trade: 'Électricité', team: 'Équipe Électricité B / Electrical Team B', hours: 2.5, periodicity: 'Hebdomadaire (Vendredi)', loto: true, active: true, notes: 'Draft XLSM W12' },
    { id: 'XL-W13', day: 5, kind: 'zone', area: 'STA', title: 'W13 · STA Trippers 1–3', zones: ['Stabilizer'], tagPattern: 'T_TP_', scopes: ['Câbles', 'Fins de course', 'AU'], trade: 'Électricité', team: 'Équipe Électricité A / Electrical Team A', hours: 3.0, periodicity: 'Hebdomadaire (Samedi)', loto: true, active: true, notes: 'Draft XLSM W13' },
    { id: 'XL-W14', day: 5, kind: 'zone', area: 'STA', title: 'W14 · STA Mobile stabilizer & conveyors', zones: ['Stabilizer'], tagPattern: '^T_|^MT_', scopes: ['Moteurs', 'Variateurs', 'Capteurs'], trade: 'Électricité & Instrumentation', team: 'Équipe Électricité B / Electrical Team B', hours: 4.0, periodicity: 'Hebdomadaire (Samedi)', loto: true, active: true, notes: 'Draft XLSM W14' },
    { id: 'XL-W15', day: 5, kind: 'recurring', area: 'SITE', title: 'W15 · Revue hebdomadaire & handover S+1', zones: [], tagPattern: '', scopes: ['Bilan OT', 'Anomalies', 'Pièces'], trade: 'Planification', team: 'Chef d’équipe / Team Lead', hours: 1.0, periodicity: 'Hebdomadaire (Samedi)', loto: false, active: true, notes: 'Draft XLSM W15' }
  ];

  const DAILY_NORMAL = [
    { id: 'NR01', task: 'Compresseurs air comprimé 1–3 / Compressed-air compressors 1–3', area: 'SITE', trade: 'Électricité', checks: 'État marche/veille, pression, température, courant/alarmes, bruit/fuites, purge selon procédure.', owner: 'Équipe Normale', days: ['Open', 'Open', 'Open', 'Open', 'Open', 'Open'], note: '' },
    { id: 'NR02', task: 'HVAC-AC 1–6 / Salles électriques (GRA, STA, SOL)', area: 'GRA', trade: 'Électricité', checks: 'État marche, température/consigne salle, alarmes, débit d’air, état filtres (nettoyage sous LOTO).', owner: 'Équipe Normale', days: ['Open', 'Open', 'Open', 'Open', 'Open', 'Open'], note: '' },
    { id: 'NR03', task: 'Salles électriques / MCC / Ventilation VFD', area: 'GRA', trade: 'Électricité', checks: 'Contrôle visuel défauts VFD, extracteurs, filtres armoires, propreté, odeur/échauffement anormal. Ne pas ouvrir sous tension.', owner: 'Équipe Normale', days: ['Open', 'Open', 'Open', 'Open', 'Open', 'Open'], note: '' },
    { id: 'NR04', task: 'Moteurs & interfaces méca-élec de la zone du jour', area: 'SITE', trade: 'Électricité', checks: 'Inspection visuelle moteur, dépoussiérage ventilateur si sûr, presse-étoupes, connexions, T°/bruit/vibration.', owner: 'Équipe Normale', days: ['Open', 'Open', 'Open', 'Open', 'Open', 'Open'], note: '' },
    { id: 'NR05', task: 'Capteurs, vannes et retours SCADA de la zone du jour', area: 'SITE', trade: 'Instrumentation', checks: 'Propreté capteurs, manœuvre/retour vannes, cohérence terrain vs SCADA, défauts communication.', owner: 'Équipe Normale', days: ['Open', 'Open', 'Open', 'Open', 'Open', 'Open'], note: '' },
    { id: 'NR06', task: 'Tersus / DISOBOX / Signaux de pesage', area: 'GRA', trade: 'Instrumentation', checks: 'Santé transmetteur, communication, cellules de charge, valeurs affichées (étalonnage sur OT approuvé uniquement).', owner: 'Instrumentiste', days: ['Open', 'Open', 'Open', 'Open', 'Open', 'Open'], note: '' },
    { id: 'NR07', task: 'Coordination production & mise à jour rapport journalier', area: 'SITE', trade: 'Planification', checks: 'Revue demandes production, autorisations d’accès/arrêt, enregistrement LOTO/dé-LOTO, travaux terminés et suivis.', owner: 'Chef d’équipe', days: ['Open', 'Open', 'Open', 'Open', 'Open', 'Open'], note: '' }
  ];

  const SHIFT_ROUTINE = [
    ...['Poste 1', 'Poste 2', 'Poste 3'].flatMap(shift => [
      { id: shift.replace(' ', '') + '-01', shift, seq: '01', area: 'SITE', trade: 'Planification', task: 'Passation de quart & revue travaux ouverts / Handover', checks: 'Revue défauts quart précédent, tâches incomplètes, LOTO actifs, contraintes production, permis, pièces.', record: 'Travaux en cours, statuts, LOTO actifs', status: 'Open', owner: '', note: '' },
      { id: shift.replace(' ', '') + '-02', shift, seq: '02', area: 'SITE', trade: 'Électricité', task: 'Inspection éclairage zones / Lighting inspection', checks: 'Vérifier éclairage zones production et installations ; signaler défauts ou zones sombres dangereuses.', record: 'Zone/tag, défaut, action corrective', status: 'Open', owner: '', note: '' },
      { id: shift.replace(' ', '') + '-03', shift, seq: '03', area: 'GRA', trade: 'Électricité', task: 'Inspection HVAC salles électriques / Electrical-room HVAC', checks: 'Vérifier marche HVAC et température/alarmes dans salles élec GRA, SOL, STA.', record: 'Salle/AC tag, état, alarme, action', status: 'Open', owner: '', note: '' },
      { id: shift.replace(' ', '') + '-04', shift, seq: '04', area: 'GRA', trade: 'Électricité', task: 'Groupes de lubrification DR1, DR2, CL1, CL2', checks: 'Contrôle visuel groupes lubrification, fuites, bruit anormal, vibration ou échauffement.', record: 'Tag équipement, observation, suivi', status: 'Open', owner: '', note: '' },
      { id: shift.replace(' ', '') + '-05', shift, seq: '05', area: 'SITE', trade: 'Électricité & Instrumentation', task: 'Support production & démarrage / Start-up support', checks: 'Assister démarrages planifiés ; confirmer disponibilité électrique et retours instrumentation avec Exploitation.', record: 'Équipements concernés, anomalie, action', status: 'Open', owner: '', note: '' },
      { id: shift.replace(' ', '') + '-06', shift, seq: '06', area: 'SITE', trade: 'Électricité & Instrumentation', task: 'Dépannage & réponse pannes / Breakdown troubleshooting', checks: 'Intervention sur défauts moteur, VFD, sectionneur, capteur, vanne, PLC/SCADA. Identifier tag exact.', record: 'Type, description, statut, suivi, photo', status: 'Open', owner: '', note: '' },
      { id: shift.replace(' ', '') + '-07', shift, seq: '07', area: 'SITE', trade: 'HSE', task: 'Contrôle LOTO & passation fin de quart / Isolation control', checks: 'Tracer chaque consignation et déconsignation ; vérifier autorisation avant remise en service. Règle : aucun shunt AU.', record: 'Points LOTO/dé-LOTO, remarques superviseur', status: 'Open', owner: '', note: '' }
    ])
  ];

  const AREA_REGISTER = [
    { id: 'REG-01', area: 'GRA', subarea: 'Burner', scope: 'Burner area; DR1, DR2, CL1, CL2; ventilateurs & résistances', day: 'Lundi', status: 'Validé', note: 'DR2/CL2 couverts ici pour éviter doublon avec Conditionneur.' },
    { id: 'REG-02', area: 'GRA', subarea: 'MainProcess', scope: 'G_GR_1, BC3–BC8, BC8.1, BC10, BC12 (sans brosses CA)', day: 'Lundi', status: 'À confirmer', note: 'BC10 et BC12 apparaissent aussi dans Filtres : trancher le rattachement principal.' },
    { id: 'REG-03', area: 'GRA', subarea: 'Final Granulation', scope: 'G_CD_1, BC22–27, BC35–40, G_PM_9–11', day: 'Lundi', status: 'Validé', note: 'Périmètre confirmé.' },
    { id: 'REG-04', area: 'GRA', subarea: 'Hopper 7', scope: 'Hopper 7 vs Hoppers 1–6', day: 'Lundi', status: 'À confirmer', note: 'Hopper 7 présent dans vue globale mais absent liste détaillée HP1–6 : confirmer sur terrain.' },
    { id: 'REG-05', area: 'GRA', subarea: 'PrimaryScreening', scope: 'Screens 1–8, PL1–8, ML1–8, VB, BC13–19, BC41–46, caméras, sectionneurs, AU, AU câble', day: 'Mardi', status: 'Validé', note: 'Contrôle complet moteurs, instruments, sécurité.' },
    { id: 'REG-06', area: 'GRA', subarea: 'Hoppers', scope: 'HP1–6, BC1–2, DISOBOX, RD25–RD30', day: 'Mardi', status: 'Validé', note: 'RD25–30 rattachés à la tournée du mardi avec zone Hoppers.' },
    { id: 'REG-07', area: 'OSBL', subarea: 'Utilités & Stockage', scope: 'Fuel, Paraffine, Eau potable, Chaudière, Acide phosphorique & sulfurique, Storm/Raw water', day: 'Mercredi', status: 'À confirmer', note: 'Détailler les tags chaudière et instrumentation manquants dans le référentiel.' },
    { id: 'REG-08', area: 'STA', subarea: 'Stabilizer', scope: 'Trippers 1–3, Mobile stabilizer, MT_BC_1–6, T_BC_04–07, MT_RD_1, MT_FN_1, MT_PM_1/2, MT_SC_1, MT_RO_1', day: 'Jeudi', status: 'À confirmer', note: 'Confirmer tous les tags mobiles MT_* sur site.' },
    { id: 'REG-09', area: 'GRA', subarea: 'SecondaryScreening', scope: 'Screens 9–16, PL9–16, ML9–16, BC28–34, BC47–56, caméras, sectionneurs, AU, AU câble', day: 'Vendredi', status: 'À confirmer', note: 'BC56 apparaît aussi dans Filtres : attribuer à une seule équipe.' },
    { id: 'REG-10', area: 'GRA', subarea: 'BagFilters', scope: 'Filters 1–20, RD1–20, FAN1–16 (vs FAN1–10), BC9–12, Scrubber Granulation', day: 'Vendredi', status: 'À confirmer', note: 'Confirmer FAN1–10 vs FAN1–16 et rattachement BC10/BC12/BC56.' },
    { id: 'REG-11', area: 'SOL', subarea: 'Solubilization', scope: 'Scrubbers 1–3, Reactor 1 & 2 + feeding, Mills S_ML_1/2, Rock & Silos', day: 'Samedi', status: 'À confirmer', note: 'Confirmer périmètre Scrubber 3 (présent en vue globale, absent liste détaillée 1–2).' }
  ];

  // Bilingual FR/EN Checklist Models
  const CHECKLIST_MODELS = [
    {
      id: 'CK-MTR', name: 'Moteur électrique / Electric motor', type: 'Moteur', version: 'v2.1',
      items: [
        { num: '01', elem: 'Sécurité / LOTO', fr: 'Consignation LOTO et vérification absence de tension (VAT) effectuées', en: 'LOTO isolation and absence of voltage test (VAT) performed', mode: 'stop', safetyLock: true },
        { num: '02', elem: 'Ventilation / Cooling', fr: 'Nettoyer grille et ventilateur moteur ; vérifier flux d’air libre', en: 'Clean motor grille and cooling fan; verify unobstructed airflow', mode: 'both' },
        { num: '03', elem: 'Boîte à bornes / Terminal box', fr: 'Contrôler serrage cosses, presse-étoupes, isolement et absence d’échauffement', en: 'Check terminal tightness, cable glands, insulation and overheating signs', mode: 'stop' },
        { num: '04', elem: 'Mesures / Readings', fr: 'Mesurer température paliers (°C), courant réel vs In (A) et vibration (mm/s)', en: 'Measure bearing temperature (°C), running current vs In (A) and vibration (mm/s)', mode: 'run', measure: { label: 'Température moteur', unit: '°C', warn: 75, alarm: 90 } },
        { num: '05', elem: 'Mécanique & Fixation', fr: 'Vérifier bruit anormal, accouplement, boulons de fixation et mise à la terre', en: 'Check abnormal noise, coupling, mounting bolts and earthing continuity', mode: 'both' }
      ]
    },
    {
      id: 'CK-VFD', name: 'Variateur de vitesse / VFD', type: 'VFD', version: 'v2.0',
      items: [
        { num: '01', elem: 'Sécurité / Décharge DC', fr: 'Consignation LOTO et respect du temps de décharge bus DC (VAT)', en: 'LOTO isolation and respect DC bus discharge time before opening', mode: 'stop', safetyLock: true },
        { num: '02', elem: 'Refroidissement / Cooling', fr: 'Contrôler ventilateurs VFD et nettoyer/remplacer filtres armoire', en: 'Check VFD cooling fans and clean/replace cabinet filters', mode: 'both' },
        { num: '03', elem: 'Paramètres & Alarmes', fr: 'Relever historique défauts, courant sortie, fréquence et température IGBT', en: 'Check fault history, output current, frequency and IGBT temperature', mode: 'run', measure: { label: 'Température radiateur VFD', unit: '°C', warn: 55, alarm: 70 } },
        { num: '04', elem: 'Câblage blindé', fr: 'Vérifier serrage puissance, reprise blindage et état des câbles moteur', en: 'Check power terminations, shield grounding and motor cable condition', mode: 'stop' }
      ]
    },
    {
      id: 'CK-SEC-AU', name: 'Sectionneur, AU & AU câble / Disconnector, E-Stop & Pull-cord', type: 'Sectionneur / AU', version: 'v2.2',
      items: [
        { num: '01', elem: 'Sectionneur local', fr: 'Contrôler état mécanique poignée, cadenassage, étiquetage TAG et contacts auxiliaires', en: 'Check local disconnector handle, padlocking, TAG label and auxiliary contacts', mode: 'both' },
        { num: '02', elem: 'Arrêt d’urgence (AU)', fr: 'Vérifier intégrité bouton coup-de-poing, voyant et absence de shunt', en: 'Verify E-stop mushroom head integrity, indicator and zero bypass', mode: 'both', safetyLock: true },
        { num: '03', elem: 'AU câble (Pull-cord)', fr: 'Contrôler tension du câble, poulies, ressorts, réarmement et retour SCADA', en: 'Check pull-cord tension, pulleys, springs, reset latch and SCADA alarm feedback', mode: 'both' },
        { num: '04', elem: 'Test fonctionnel', fr: 'Effectuer essai de déclenchement coordonné avec production (aucun shunt toléré)', en: 'Perform functional trip test coordinated with Production (no bypass allowed)', mode: 'stop' }
      ]
    },
    {
      id: 'CK-INST', name: 'Instrumentation & Caméra / Instruments & Camera', type: 'Instrument', version: 'v2.0',
      items: [
        { num: '01', elem: 'Propreté & Optique', fr: 'Nettoyer capteur, sonde ou objectif caméra ; vérifier protection poussière', en: 'Clean sensor, probe or camera lens; check dust protection cover', mode: 'both' },
        { num: '02', elem: 'Raccordement & Signal', fr: 'Vérifier presse-étoupe, boucle 4–20 mA / bus et stabilité du signal', en: 'Check cable gland, 4–20 mA loop / fieldbus and signal stability', mode: 'run', measure: { label: 'Écart Terrain vs SCADA', unit: '%', warn: 1.5, alarm: 3.0 } },
        { num: '03', elem: 'Cohérence SCADA', fr: 'Comparer valeur locale / afficheur avec indication salle de contrôle SCADA', en: 'Compare local reading with SCADA control room indication', mode: 'run' }
      ]
    },
    {
      id: 'CK-COMP', name: 'Compresseur air comprimé / Air compressor', type: 'Compresseur', version: 'v2.0',
      items: [
        { num: '01', elem: 'Paramètres marche', fr: 'Relever pression refoulement (bar), température huile/air (°C) et heures de marche', en: 'Record discharge pressure (bar), oil/air temperature (°C) and running hours', mode: 'run', measure: { label: 'Température refoulement', unit: '°C', warn: 90, alarm: 105 } },
        { num: '02', elem: 'Sécheur & Purges', fr: 'Vérifier point de rosée, purges condensats et absence de fuites air/huile', en: 'Check dew point, condensate drains and absence of air/oil leaks', mode: 'run' },
        { num: '03', elem: 'Filtres & Courant', fr: 'Vérifier ΔP filtres air/huile/séparateur et intensité moteur', en: 'Check air/oil/separator filter ΔP and motor current', mode: 'both' }
      ]
    },
    {
      id: 'CK-SE-BT', name: 'Salle électrique BT / MCC / Electrical Room LV', type: 'Salle électrique BT', version: 'v2.0',
      items: [
        { num: '01', elem: 'Ambiance & Température', fr: 'Relever température ambiante salle (°C), hygiène, éclairage normal et secours', en: 'Record room temperature (°C), cleanliness, normal and emergency lighting', mode: 'run', measure: { label: 'Température salle électrique', unit: '°C', warn: 28, alarm: 34 } },
        { num: '02', elem: 'Armoires MCC & VFD', fr: 'Inspection visuelle façades, voyants défauts, bruit anormal, odeur d’échauffement', en: 'Visual check of MCC fronts, fault LEDs, abnormal noise or burning smell', mode: 'run' },
        { num: '03', elem: 'Ventilation & Thermographie', fr: 'Vérifier extracteurs, filtres portes et prévoir thermographie IR périodique', en: 'Check exhaust fans, door filters and periodic IR thermography schedule', mode: 'both' }
      ]
    },
    {
      id: 'CK-SE-MT', name: 'Salle électrique MT / Electrical Room MV', type: 'Salle électrique MT', version: 'v1.5',
      items: [
        { num: '01', elem: 'Habilitation & Accès', fr: 'Vérifier habilitation électrique MT valide, EPI arc-flash et tapis isolant', en: 'Verify valid MV electrical certification, arc-flash PPE and insulating mat', mode: 'both', safetyLock: true },
        { num: '02', elem: 'Cellules MT & Relais', fr: 'Contrôle visuel pression SF6, voyants relais de protection, présence tension', en: 'Visual check SF6 pressure, protection relay indicators and voltage presence', mode: 'run' },
        { num: '03', elem: 'Transformateurs', fr: 'Relever température enroulements/huile et bruit anormal transformateur', en: 'Record winding/oil temperature and check transformer noise', mode: 'run', measure: { label: 'Température transfo', unit: '°C', warn: 75, alarm: 95 } }
      ]
    },
    {
      id: 'CK-HVAC', name: 'HVAC Salle électrique / Electrical Room HVAC', type: 'HVAC', version: 'v2.0',
      items: [
        { num: '01', elem: 'Fonctionnement & Consigne', fr: 'Vérifier compresseur HVAC, soufflage, température de consigne et basculement secours', en: 'Check HVAC compressor, airflow, setpoint temperature and standby changeover', mode: 'run', measure: { label: 'Température soufflage', unit: '°C', warn: 24, alarm: 29 } },
        { num: '02', elem: 'Filtres & Condenseur', fr: 'Contrôler encrassement filtres air et condenseur extérieur (nettoyage sous LOTO)', en: 'Check air filters and outdoor condenser fouling (clean under LOTO)', mode: 'both' },
        { num: '03', elem: 'Condensats & Alarmes', fr: 'Vérifier évacuation condensats et absence d’alarme haute température au SCADA', en: 'Check condensate drain and zero high-temperature alarm in SCADA', mode: 'run' }
      ]
    }
  ];

  const DEFAULT_PM_TASKS = [
    { id: 'PM-001', title: 'Ronde quotidienne Compresseurs 1–3 / Daily compressors check', area: 'SITE', zone: 'Zone Compresseur', assetTag: 'COMP-01', equipmentType: 'Compresseur', periodicityType: 'Quotidienne', intervalDays: 1, weekday: '', hourInterval: 0, duration: 0.75, trade: 'Électricité', checklistId: 'CK-COMP', loto: false, lastDone: '2026-12-08', active: true, scopes: ['Pression', 'Température', 'Purge', 'Alarmes'] },
    { id: 'PM-002', title: 'Contrôle Burner (Instrum & Électricité) / Burner check', area: 'GRA', zone: 'Burner', assetTag: 'G_BR_1', equipmentType: 'Brûleur', periodicityType: 'Hebdomadaire', intervalDays: 7, weekday: 0, hourInterval: 0, duration: 2.0, trade: 'Électricité & Instrumentation', checklistId: 'CK-INST', loto: true, lastDone: '2026-12-02', active: true, scopes: ['Instruments', 'Brûleurs', 'Ventilateurs', 'Résistances'] },
    { id: 'PM-003', title: 'Inspection Primary (Cribles, Vibrateurs, PL, Molinos, Convoyeurs, Caméras, AU)', area: 'GRA', zone: 'PrimaryScreening', assetTag: 'G_SC_1', equipmentType: 'Crible / Convoyeur', periodicityType: 'Hebdomadaire', intervalDays: 7, weekday: 1, hourInterval: 0, duration: 4.0, trade: 'Électricité & Instrumentation', checklistId: 'CK-MTR', loto: true, lastDone: '2026-12-03', active: true, scopes: ['Moteurs', 'Instruments', 'Caméras', 'Sectionneurs', 'AU & AU câble'] },
    { id: 'PM-004', title: 'Inspection Hoppers 1–6 & Redlers 25–30 / Hoppers & RD25–30', area: 'GRA', zone: 'Hoppers', assetTag: 'G_RD_25', equipmentType: 'Redler / Trémie', periodicityType: 'Hebdomadaire', intervalDays: 7, weekday: 1, hourInterval: 0, duration: 2.0, trade: 'Électricité & Instrumentation', checklistId: 'CK-MTR', loto: true, lastDone: '2026-12-03', active: true, scopes: ['DISOBOX', 'Vibreurs', 'Redlers 25–30'] },
    { id: 'PM-005', title: 'Ronde OSBL (Fuel, Paraffine, Eau potable, Chaudière, Acides)', area: 'OSBL', zone: 'Fuel', assetTag: 'U_PM_1', equipmentType: 'Pompe / Instrumentation', periodicityType: 'Hebdomadaire', intervalDays: 7, weekday: 2, hourInterval: 0, duration: 5.5, trade: 'Électricité & Instrumentation', checklistId: 'CK-INST', loto: true, lastDone: '2026-12-04', active: true, scopes: ['Pompes', 'Cuves', 'Vannes', 'SCADA'] },
    { id: 'PM-006', title: 'Inspection Stabilizer (Trippers 1–3 & Mobile Stabilizer)', area: 'STA', zone: 'Stabilizer', assetTag: 'T_TP_1', equipmentType: 'Tripper / Convoyeur', periodicityType: 'Hebdomadaire', intervalDays: 7, weekday: 3, hourInterval: 0, duration: 5.0, trade: 'Électricité & Instrumentation', checklistId: 'CK-SEC-AU', loto: true, lastDone: '2026-12-05', active: true, scopes: ['Trippers', 'Guidage câbles', 'Fins de course', 'AU'] },
    { id: 'PM-007', title: 'Inspection Secondary + Filtres & FAN', area: 'GRA', zone: 'SecondaryScreening', assetTag: 'G_SC_9', equipmentType: 'Crible / Filtres / FAN', periodicityType: 'Hebdomadaire', intervalDays: 7, weekday: 4, hourInterval: 0, duration: 6.0, trade: 'Électricité & Instrumentation', checklistId: 'CK-MTR', loto: true, lastDone: '2026-11-28', active: true, scopes: ['Moteurs', 'Caméras', 'Sectionneurs', 'AU câble', 'Filtres & FAN'] },
    { id: 'PM-008', title: 'Inspection Solubilization All (Scrubbers, Réacteurs, Mills)', area: 'SOL', zone: 'Reactor 1', assetTag: 'S_ML_1', equipmentType: 'Réacteur / Mill / Scrubber', periodicityType: 'Hebdomadaire', intervalDays: 7, weekday: 5, hourInterval: 0, duration: 5.5, trade: 'Électricité & Instrumentation', checklistId: 'CK-MTR', loto: true, lastDone: '2026-12-01', active: true, scopes: ['Scrubbers', 'Réacteurs 1–2', 'Mills', 'Vannes'] },
    { id: 'PM-009', title: 'Thermographie IR armoires MCC & VFD (GRA/STA/SOL)', area: 'GRA', zone: 'Salle électrique Granulation', assetTag: 'SE-GRA-MCC', equipmentType: 'Salle électrique BT', periodicityType: 'Mensuelle', intervalDays: 30, weekday: 0, hourInterval: 0, duration: 3.0, trade: 'Électricité', checklistId: 'CK-SE-BT', loto: false, lastDone: '2026-11-05', active: true, scopes: ['Thermographie IR', 'MCC', 'VFD'] },
    { id: 'PM-010', title: 'Test périodique des Arrêts d’Urgence (AU & AU câble)', area: 'GRA', zone: 'PrimaryScreening', assetTag: 'G_BC_13.1', equipmentType: 'Sectionneur / AU', periodicityType: 'Mensuelle', intervalDays: 30, weekday: 1, hourInterval: 0, duration: 2.5, trade: 'Électricité', checklistId: 'CK-SEC-AU', loto: true, lastDone: '2026-11-10', active: true, scopes: ['AU', 'AU câble', 'Sectionneurs'] },
    { id: 'PM-011', title: 'Nettoyage & contrôle filtres HVAC salles électriques AC1–6', area: 'GRA', zone: 'HVAC Granulation', assetTag: 'HVAC-GRA-AC1-2', equipmentType: 'HVAC', periodicityType: 'Mensuelle', intervalDays: 30, weekday: 3, hourInterval: 0, duration: 2.0, trade: 'Électricité', checklistId: 'CK-HVAC', loto: true, lastDone: '2026-11-15', active: true, scopes: ['HVAC-AC1–6', 'Filtres', 'Condensats'] },
    { id: 'PM-012', title: 'Révision moteur & graissage paliers Broyeurs / Granulateur (2000h)', area: 'GRA', zone: 'MainProcess', assetTag: 'G_GR_1', equipmentType: 'Moteur haute puissance', periodicityType: 'Compteur (heures)', intervalDays: 90, weekday: '', hourInterval: 2000, lastCounter: 2000, duration: 4.0, trade: 'Électricité', checklistId: 'CK-MTR', loto: true, lastDone: '2026-09-15', active: true, scopes: ['Isolement mégohmmètre', 'Paliers', 'Alignement'] },
    { id: 'PM-013', title: 'Étalonnage annuel transmetteurs pression/niveau critiques', area: 'OSBL', zone: 'AcidsDosification', assetTag: 'G-PT-10', equipmentType: 'Instrument', periodicityType: 'Annuelle', intervalDays: 365, weekday: '', hourInterval: 0, duration: 3.0, trade: 'Instrumentation', checklistId: 'CK-INST', loto: false, lastDone: '2025-12-18', active: true, scopes: ['0-25-50-75-100%', 'Certificat PDF'] }
  ];

  const DEFAULT_PARTS = [
    { id: 'P-1001', code: 'EL-AU-01', name: 'Interrupteur AU à câble IP67 / Pull-cord E-stop switch', ref: 'XY2CE1A250', location: 'Magasin A-02', qty: 6, min: 4, max: 12, unit: 'pcs', price: 1450, critical: true, compatible: 'Convoyeurs BC, Primary, Secondary' },
    { id: 'P-1002', code: 'EL-SEC-40', name: 'Sectionneur cadenassable 3P 40A IP65 / Lockable disconnector', ref: 'VBF02GE', location: 'Magasin A-04', qty: 8, min: 5, max: 15, unit: 'pcs', price: 620, critical: true, compatible: 'Moteurs < 18.5 kW' },
    { id: 'P-1003', code: 'IN-PT-01', name: 'Transmetteur de pression 4–20 mA 0–10 bar / Pressure transmitter', ref: 'PMP51-AA21', location: 'Magasin B-01', qty: 3, min: 3, max: 6, unit: 'pcs', price: 4200, critical: true, compatible: 'G-PT-09, G-PT-10, Scrubbers' },
    { id: 'P-1004', code: 'EL-FLT-VFD', name: 'Kit filtre ventilateur armoire VFD / VFD cabinet fan filter kit', ref: 'SK3325200', location: 'Magasin A-09', qty: 14, min: 10, max: 30, unit: 'kit', price: 180, critical: false, compatible: 'Salles électriques GRA/STA/SOL' },
    { id: 'P-1005', code: 'IN-RJ45-IND', name: 'Connecteur RJ45 industriel blindé / Shielded industrial RJ45', ref: '6GK1901-1BB10', location: 'Magasin B-05', qty: 18, min: 10, max: 30, unit: 'pcs', price: 240, critical: false, compatible: 'MCC1–SW5, Réseau SCADA' },
    { id: 'P-1006', code: 'EL-CMP-KIT', name: 'Kit maintenance Compresseur / Compressor service kit', ref: '2901-1622-00', location: 'Magasin C-01', qty: 2, min: 3, max: 6, unit: 'kit', price: 3800, critical: true, compatible: 'COMP-01, COMP-02, COMP-03' },
    { id: 'P-1007', code: 'ME-BRG-6316', name: 'Roulement moteur 6316-2Z C3 / Motor bearing', ref: 'SKF-6316-2ZC3', location: 'Magasin D-03', qty: 4, min: 4, max: 10, unit: 'pcs', price: 950, critical: true, compatible: 'Moteurs 45–55 kW (Mills, Convoyeurs)' }
  ];

  const DEFAULT_STAFF = [
    { id: 'STF-1', name: 'A. AZIMAT', role: 'Responsable maintenance', trade: 'Électricité / Automation', area: 'SITE', rate: 220, certs: [{ name: 'Habilitation Élec BT/HT (B2V/H2V)', expiry: '2027-06-30' }, { name: 'Consignation LOTO', expiry: '2027-09-01' }] },
    { id: 'STF-2', name: 'H. LAHROUCH', role: 'Chef d’équipe', trade: 'Électricité', area: 'GRA', rate: 170, certs: [{ name: 'Habilitation Élec BT/MT', expiry: '2027-03-15' }, { name: 'Travail en hauteur', expiry: '2027-01-20' }] },
    { id: 'STF-3', name: 'K. BENALI', role: 'Technicien', trade: 'Instrumentation', area: 'SITE', rate: 150, certs: [{ name: 'Habilitation Élec BT (BR)', expiry: '2027-05-10' }, { name: 'Métrologie & Étalonnage', expiry: '2027-11-01' }] },
    { id: 'STF-4', name: 'Y. MANSOURI', role: 'Technicien', trade: 'Électricité', area: 'STA', rate: 145, certs: [{ name: 'Habilitation Élec BT', expiry: '2026-12-28' }, { name: 'Consignation LOTO', expiry: '2027-04-12' }] },
    { id: 'STF-5', name: 'M. EL FASSI', role: 'Technicien', trade: 'Électricité', area: 'SOL', rate: 145, certs: [{ name: 'Espaces confinés & Chimie', expiry: '2027-02-18' }, { name: 'Habilitation Élec BT', expiry: '2027-08-01' }] }
  ];

  const DEFAULT_CALIBRATIONS = [
    { id: 'CAL-01', tag: 'G-PT-10', desc: 'Transmetteur pression / Pressure transmitter G-PT-10', range: '0–10 bar', tolerance: '±0.5 %', periodicity: '12 mois', lastCal: '2026-09-17', nextCal: '2027-09-17', standard: 'Druck DPI 611 (#ET-04)', maxError: 0.18, result: 'Conforme' },
    { id: 'CAL-02', tag: 'G-PT-09', desc: 'Transmetteur pression / Pressure transmitter G-PT-09', range: '0–10 bar', tolerance: '±0.5 %', periodicity: '12 mois', lastCal: '2026-01-10', nextCal: '2027-01-10', standard: 'Druck DPI 611 (#ET-04)', maxError: 0.22, result: 'Conforme' },
    { id: 'CAL-03', tag: 'G-TE-50', desc: 'Sonde température / Temperature sensor G-GR-1', range: '0–250 °C', tolerance: '±1.0 °C', periodicity: '12 mois', lastCal: '2025-12-15', nextCal: '2026-12-15', standard: 'Fluke 724 (#ET-02)', maxError: 0.4, result: 'À échéance' },
    { id: 'CAL-04', tag: 'G-LT-9', desc: 'Niveau radar / Radar level G-DC-1', range: '0–8 m', tolerance: '±5 mm', periodicity: '12 mois', lastCal: '2026-06-20', nextCal: '2027-06-20', standard: 'Télémètre laser (#ET-07)', maxError: 2.0, result: 'Conforme' }
  ];

  const FAILURE_CODES = {
    symptoms: ['Arrêt intempestif / Tripped', 'Surchauffe / Overheating', 'Bruit / Vibration anormale', 'Défaut communication SCADA / VFD', 'Signal instable / Hors tolérance', 'Câble / Connecteur endommagé', 'Défaut AU / AU câble', 'Fuite / Encrassement'],
    causes: ['Usure mécanique / Roulement', 'Poussière / Encrassement ventilation', 'Serrage défectueux / Faux contact', 'Câble coupé / Humidité', 'Défaillance composant électronique', 'Surcharge procédé / Bourrage', 'Dérive capteur / Étalonnage'],
    remedies: ['Remplacement composant / capteur', 'Nettoyage et soufflage (LOTO)', 'Resserrage et réfection câblage', 'Réinitialisation et réglage VFD', 'Étalonnage / Ajustement zéro-portée', 'Remplacement roulement / graissage', 'Réarmement et test fonctionnel AU']
  };

  const ROLES = [
    'Responsable maintenance',
    'Planificateur',
    'Chef d’équipe',
    'Technicien',
    'Opérateur / Exploitation',
    'Magasinier',
    'HSE'
  ];

  return {
    AREA_LABELS,
    DEFAULT_AREAS,
    areaGroup,
    isRemovedBrush,
    translateToBilingual,
    needsTranslation,
    computeNominalCurrent,
    inferVoltage,
    buildAreasRegistry,
    DAYS,
    SLOTS, NORMAL_HOURS, NORMAL_TIMES, SHIFT_TEAMS, DEFAULT_ROTATION, PLAN_TYPES, SUNDAY_BLOCKS, normalizeBlock, fixScrubberGranulation, DEFAULT_CREW_NAMES, FLOW_FAMILIES,
    ROLES,
    enrichAssets,
    USER_WEEKLY_MATRIX,
    XLSM_DRAFT_MATRIX,
    DAILY_NORMAL,
    SHIFT_ROUTINE,
    AREA_REGISTER,
    CHECKLIST_MODELS,
    DEFAULT_PM_TASKS,
    DEFAULT_PARTS,
    DEFAULT_STAFF,
    DEFAULT_CALIBRATIONS,
    FAILURE_CODES
  };
})();
