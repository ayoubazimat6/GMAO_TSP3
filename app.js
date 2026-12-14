/* ============================================================================
 * GMAO TSP3 — app.js — CHANGELOG v7
 *  B. Planning interactif : sélection multiple Ctrl+clic (déplacer / dupliquer / supprimer /
 *     affecter), duplication multi-jours × multi-postes, annuler/rétablir (20 actions, Ctrl+Z/Y),
 *     « + » par cellule pré-rempli, ajout d'une tâche PM existante par cellule, vue compacte /
 *     détaillée, filtres persistés (localStorage), badges source W/P/R/C, détection de conflits
 *     (detectConflicts), cache matchBlockAssets par bloc, glisser-déposer.
 *  C. Document imprimable : QR code réel (lien vers la vue consolidée), « Page X / Y »,
 *     filigrane BROUILLON / VERSION DIFFUSABLE, instantané horodaté dans db.audit,
 *     portrait / paysage, sections cochables, format Référence (1 page) / Complet, routines
 *     Normal / Poste, équipement TAG + désignation, signature par ligne, remarques, PDF via print.
 *  D. Vue consolidée : 6 sources (W, P, R-Normal, R-Poste, O, Z), 12 filtres + 3 cases (retard,
 *     sans technicien, conflit), compteur « X lignes sur Y », KPI dynamiques, tri, regroupement,
 *     timeline techniciens × jours, CRUD en ligne par source, export CSV et impression filtrés,
 *     génération des OT manquants.
 *  E. Rôle des responsables : A. AZIMAT et H. LAHROUCH = valideurs, non exécutants
 *     (isExecutor / executorOverride) ; exclus des listes, de l'auto-affectation et des KPI ;
 *     sélecteur « Responsable validation » dans bloc, OT, PM ; section Paramètres dédiée.
 *  F. Export / Import : base complète JSON (gmao_tsp3_export_AAAA-MM-JJ_HHmm.json), validation
 *     des clés, résumé de confirmation, remplacement intégral, audit ; données utilisateur
 *     intégrées (user_data.js) + bouton « Intégrer techniciens & tâches embarqués ».
 * ========================================================================== */
(function () {
  const KEY_V3 = 'gmao_tsp3_v3';
  let saveRev = 0;
  const matchCache = new Map(); // cache matchBlockAssets par blockId (vidé à chaque save())
  const KEY_V2 = 'gmao_tsp3_v2';
  const IMPORT = window.GMAO_IMPORT || { assets: [], history: [], meta: {} };
  const S = window.GMAO_SEED;

  const WO_STATUSES = [
    'Brouillon / Draft',
    'À planifier / To schedule',
    'Planifié / Planned',
    'Libéré / Released',
    'En cours / In progress',
    'En attente / On hold',
    'Terminé / Completed',
    'Clôturé / Closed',
    'Annulé / Cancelled'
  ];

  const DI_STATUSES = ['Nouvelle', 'Validée', 'Transformée en OT', 'Rejetée', 'Clôturée'];

  const DEFAULT_TEAMS = [
    'Équipe Électricité A / Electrical Team A',
    'Équipe Électricité B / Electrical Team B',
    'Équipe Instrumentation / Instrumentation Team',
    'Équipe de quart (Shift 2/3) / Shift Team',
    'Sous-traitant / Contractor'
  ];

  const $ = sel => document.querySelector(sel);
  const $$ = sel => [...document.querySelectorAll(sel)];

  function nextMonday(baseDate) {
    const d = baseDate ? new Date(baseDate) : new Date();
    const day = d.getDay();
    const diff = day === 0 ? 1 : (day === 1 ? 0 : 8 - day);
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  function todayStr() {
    return new Date().toISOString().slice(0, 10);
  }

  function addDays(dateStr, n) {
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }

  function fmt(d) {
    if (!d) return '—';
    const dt = new Date(d.length === 10 ? d + 'T00:00:00' : d);
    if (isNaN(dt)) return d;
    return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function esc(v = '') {
    return String(v ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m]));
  }

  function uid(prefix) {
    return prefix + '-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  }

  function buildSeedDB(v2Old) {
    const d = buildSeedDBRaw(v2Old);
    migrate(d, true);
    return d;
  }

  function buildSeedDBRaw(v2Old) {
    // Données utilisateur intégrées (techniciens, équipes, rotation, plan, PM, OT, actifs)
    if (window.GMAO_USER_DB) return structuredClone(window.GMAO_USER_DB);
    const rawAssets = (v2Old && Array.isArray(v2Old.assets) && v2Old.assets.length) ? v2Old.assets : IMPORT.assets;
    const assets = S.enrichAssets(rawAssets);
    const oldWos = (v2Old && Array.isArray(v2Old.workorders)) ? v2Old.workorders.map(w => ({
      origin: 'Plan weekly',
      lotoValidated: !w.loto,
      permitValidated: !w.loto,
      partsUsed: [],
      laborRate: 160,
      extraCost: 0,
      ...w
    })) : [];

    const staff = structuredClone(S.DEFAULT_STAFF).map(s => ({ ...s, team: defaultTeamFor(s), shiftGroup: 'Normal' }));
    return {
      version: 6,
      areas: S.buildAreasRegistry(assets, null),
      shiftRotation: { ...structuredClone(S.DEFAULT_ROTATION), anchor: nextMonday() },
      settings: {
        user: v2Old?.settings?.user || 'A. AZIMAT',
        role: 'Responsable maintenance',
        site: 'TSP3',
        lang: 'FR/EN',
        capacity: v2Old?.settings?.capacity || 8,
        weekStart: v2Old?.settings?.weekStart || nextMonday(),
        matrixPreset: 'TSP3_USER',
        factory: 'TSP3',
        logo: '',
        responsibles: structuredClone(DEFAULT_RESPONSIBLES)
      },
      teams: (v2Old?.teams && v2Old.teams.length) ? v2Old.teams : structuredClone(DEFAULT_TEAMS),
      assets,
      history: (v2Old?.history && v2Old.history.length) ? v2Old.history : structuredClone(IMPORT.history || []),
      weeklyMatrix: presetBlocks('TSP3_USER'),
      dailyNormal: structuredClone(S.DAILY_NORMAL),
      shiftRoutine: structuredClone(S.SHIFT_ROUTINE),
      areaRegister: structuredClone(S.AREA_REGISTER),
      checklistModels: structuredClone(S.CHECKLIST_MODELS),
      checklistsDone: [],
      pmTasks: structuredClone(S.DEFAULT_PM_TASKS),
      requests: [],
      workorders: oldWos,
      parts: structuredClone(S.DEFAULT_PARTS),
      stockMoves: [],
      staff,
      lotoLogs: [],
      calibrations: structuredClone(S.DEFAULT_CALIBRATIONS),
      audit: v2Old?.audit || [{ a: 'Initialisation GMAO TSP3 v3', d: `${assets.length} actifs chargés`, at: new Date().toLocaleString('fr-FR') }]
    };
  }

  const DEFAULT_RESPONSIBLES = [
    { name: 'Ayyoub AZIMAT', role: 'Responsable maintenance' },
    { name: 'Hamza LAHROUCH', role: 'Responsable maintenance' }
  ];
  function presetBlocks(p) {
    const base = structuredClone(p === 'XLSM_DRAFT' ? S.XLSM_DRAFT_MATRIX : S.USER_WEEKLY_MATRIX);
    return [...base, ...structuredClone(S.SUNDAY_BLOCKS)].map(S.normalizeBlock);
  }

  // Un responsable / valideur n'est pas un exécutant : nom (même nom de famille + initiale) ou fonction
  function isRespPerson(s, resp) {
    const nz = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
    const sn = x => nz(String(x || '').trim().split(/\s+/).pop());
    return (resp || []).some(r => sn(r.name) && sn(r.name) === sn(s.name) && nz(r.name)[0] === nz(s.name)[0]) || /responsable|superviseur/i.test(s.role || '');
  }

  function defaultTeamFor(s) {
    return /instrument/i.test(s.trade || '') ? DEFAULT_TEAMS[2] : DEFAULT_TEAMS[0];
  }

  // Mise à niveau des données déjà enregistrées dans le navigateur (v3 -> v4)
  // - supprime les brosses CA (G_CA_BC*) non installées
  // - force les désignations FR / EN (plus d'espagnol)
  // - calcule le courant nominal manquant
  // - crée le registre Areas / Sous-zones et l'équipe des techniciens
  function migrate(d, force) {
    if (!force && d.version >= 7 && d.areas) return { removed: 0, translated: 0 };
    const before = d.assets.length;
    d.assets = d.assets.filter(a => !S.isRemovedBrush(a));
    const removed = before - d.assets.length;
    let translated = 0;
    d.assets.forEach(a => {
      if (S.needsTranslation(a.name)) { a.name = S.translateToBilingual(a.name, a); translated++; }
      if (a.class !== 'Instrumentation' && (a.nominalCurrent === undefined || a.nominalCurrent === '')) {
        const v = a.voltage || a.specs?.voltage || S.inferVoltage(a);
        const In = S.computeNominalCurrent(a.power, v);
        if (In !== '') { a.nominalCurrent = In; a.specs = a.specs || {}; a.specs.nominalCurrent = In; a.specs.voltage = a.specs.voltage || v; }
      }
      (a.components || []).forEach(c => {
        if (/moteur|motor/i.test(c.type || '') && !c.manual && a.nominalCurrent !== undefined) { c.power = a.power || c.power || ''; c.nominalCurrent = a.nominalCurrent; }
      });
    });
    d.teams = (d.teams && d.teams.length) ? d.teams : structuredClone(DEFAULT_TEAMS);
    d.staff = (d.staff || []).map(s => ({ ...s, team: s.team || defaultTeamFor(s) }));
    d.areas = S.buildAreasRegistry(d.assets, d.areas);
    // --- v5 : postes (Normal / Shift 1-2-3), dimanche, rotation, document imprimable
    d.settings = d.settings || {};
    d.weeklyMatrix = (d.weeklyMatrix || []).map(S.normalizeBlock);
    if (!d.weeklyMatrix.some(b => b.day === 6)) d.weeklyMatrix.push(...structuredClone(S.SUNDAY_BLOCKS).map(S.normalizeBlock));
    d.shiftRoutine = d.shiftRoutine || [];
    d.shiftRotation = d.shiftRotation || { ...structuredClone(S.DEFAULT_ROTATION), anchor: d.settings.weekStart || nextMonday() };
    d.staff.forEach(s => { if (!s.shiftGroup) s.shiftGroup = 'Normal'; });
    d.settings.factory = d.settings.factory || 'TSP3';
    d.settings.logo = d.settings.logo || '';
    d.settings.responsibles = d.settings.responsibles || structuredClone(DEFAULT_RESPONSIBLES);
    // --- v6 : Scrubber Granulation, noms de postes/équipes, affectation nominative, instruments de débit
    const fixTxt = x => String(x || '').replace(/Scrubbers? ?4/gi, 'Scrubber Granulation');
    S.fixScrubberGranulation(d.assets);
    d.areas.forEach(a => { a.subareas = [...new Set(a.subareas.map(z => /^Scrubbers? ?4$/i.test(z) ? 'Scrubber Granulation' : z))].sort(); });
    d.weeklyMatrix.forEach(b => { b.title = fixTxt(b.title); b.zones = [...new Set((b.zones || []).map(fixTxt))]; });
    (d.pmTasks || []).forEach(p => { p.zone = fixTxt(p.zone); });
    const seenReg = new Set();
    d.areaRegister = (d.areaRegister || []).map(r => ({ ...r, subarea: fixTxt(r.subarea), scope: fixTxt(r.scope) }))
      .filter(r => { const k = `${r.area}|${r.subarea}`; if (/Scrubber Granulation/.test(r.subarea)) { if (seenReg.has(k)) return false; seenReg.add(k); } return true; });
    d.settings.crewNames = d.settings.crewNames || structuredClone(S.DEFAULT_CREW_NAMES);
    d.settings.locks = d.settings.locks || {};
    if (d.settings.printPerPage === undefined) d.settings.printPerPage = true;
    d.shiftRoutine.forEach(r => { r.shift = String(r.shift).replace(/^Shift (\d)/, 'Poste $1'); });
    if (!d.shiftRoutine.some(r => r.shift === 'Poste 1')) d.shiftRoutine.unshift(...structuredClone(S.SHIFT_ROUTINE.filter(r => r.shift === 'Poste 1')));
    d.workorders.forEach(w => { w.shift = String(w.shift || '').replace(/^Shift (\d)/, 'Poste $1'); });
    d.calibrations = d.calibrations || [];
    if (!d.flowCalImported) {
      flowInstruments(d.assets).forEach(a => { if (!d.calibrations.some(c => c.tag === a.tag)) d.calibrations.push(newCalFromAsset(a)); });
      d.flowCalImported = true;
    }
    // --- v7 : responsables = valideurs (pas exécutants), routines de poste par jour, options d'impression
    const respList = d.settings.responsibles || [];
    d.staff.forEach(s => {
      if (!s.executorOverride) s.isExecutor = !isRespPerson(s, respList);
      else if (s.isExecutor === undefined) s.isExecutor = true;
    });
    const nonExec = new Set(d.staff.filter(s => s.isExecutor === false).map(s => s.name));
    d.weeklyMatrix.forEach(b => {
      b.techs = (b.techs || []).filter(n => !nonExec.has(n));
      Object.keys(b.weekTechs || {}).forEach(k => { b.weekTechs[k] = b.weekTechs[k].filter(n => !nonExec.has(n)); });
    });
    d.workorders.forEach(w => { if (w.tech) w.tech = w.tech.split(',').map(x => x.trim()).filter(n => n && !nonExec.has(n)).join(', '); });
    (d.pmTasks || []).forEach(p => { if (Array.isArray(p.techs)) p.techs = p.techs.filter(n => !nonExec.has(n)); });
    d.shiftRoutine.forEach(r => { if (!Array.isArray(r.days)) r.days = Array(7).fill(r.status || 'Open'); });
    d.settings.printOpts = { orient: 'landscape', format: 'full', routinesNormal: true, routinesShift: true, eqDetail: true, showQR: true, wm: 'auto', wmText: '', title: '', subtitle: '', showResp: true, showMeta: true, hiddenCols: [], colW: {}, hiddenRows: [], hideWOs: false, remarksText: '', footerNote: '', logoH: 46, logo2Pos: 'left', ...(d.settings.printOpts || {}), sections: { header: true, legend: true, rotation: true, days: true, summary: true, visa: true, remarks: true, ...((d.settings.printOpts || {}).sections || {}) } };
    d.settings.weeklyCompact = !!d.settings.weeklyCompact;
    d.version = 7;
    if (removed || translated) {
      d.audit = d.audit || [];
      d.audit.unshift({ a: 'Mise à niveau référentiel', d: `${removed} brosses CA supprimées · ${translated} désignations FR/EN corrigées`, at: new Date().toLocaleString('fr-FR') });
    }
    return { removed, translated };
  }

  function loadDB() {
    try {
      const v3 = localStorage.getItem(KEY_V3);
      if (v3) {
        const parsed = JSON.parse(v3);
        if (parsed && Array.isArray(parsed.assets)) {
          migrate(parsed);
          localStorage.setItem(KEY_V3, JSON.stringify(parsed));
          return parsed;
        }
      }
      const v2Raw = localStorage.getItem(KEY_V2);
      const v2 = v2Raw ? JSON.parse(v2Raw) : null;
      const fresh = buildSeedDB(v2);
      localStorage.setItem(KEY_V3, JSON.stringify(fresh));
      return fresh;
    } catch {
      return buildSeedDB(null);
    }
  }

  let db = loadDB();
  let view = 'dashboard';
  let subTabs = {
    weekly: 'interactive',
    workorders: 'wo',
    woMode: 'list',
    operations: 'stock',
    checklists: 'round',
    history: 'kpi'
  };
  let assetTreeFilter = { area: '', zone: '' };
  let selectedRoundDay = Math.min(6, Math.max(0, (new Date().getDay() + 6) % 7));
  let dragBlockId = null;
  let assetSel = new Set();
  let wkF = { matrix: {}, print: {}, cal: {}, cons: {} };
  let undoStack = [], redoStack = [], selBlocks = new Set();
  const woSel = new Set();
  let consUI = { sortKey: 'day', dir: 1, group: '', view: 'table' };

  // Sauvegarde localStorage ; en cas de quota dépassé, allège l'audit puis réessaie
  function save() {
    matchCache.clear(); saveRev++;
    try { localStorage.setItem(KEY_V3, JSON.stringify(db)); return true; }
    catch (e) {
      try {
        db.audit = (db.audit || []).slice(0, 40).map(x => { const y = { ...x }; delete y.snap; return y; });
        localStorage.setItem(KEY_V3, JSON.stringify(db));
        toast('Espace local presque plein — journal allégé. Pensez à exporter la base.');
        return true;
      } catch (e2) { toast('Espace local plein — exportez la base en JSON / Local storage full'); return false; }
    }
  }

  function audit(action, detail) {
    db.audit.unshift({ a: action, d: detail, user: db.settings.user, role: db.settings.role, at: new Date().toLocaleString('fr-FR') });
    db.audit = db.audit.slice(0, 150);
  }

  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function pill(v, c = 'gray') {
    return `<span class="tag tag-${c}">${esc(v || '—')}</span>`;
  }

  function statusBadge(v) {
    const s = String(v || '');
    const c = /(Terminé|Completed|Clôturé|Closed|Validé|OK|Conforme|En service)/i.test(s) ? 'green'
      : /(Cours|Progress|Libéré|Released)/i.test(s) ? 'blue'
      : /(Urg|Non|Rejet|Anomalie|En retard|Arrêté|KO|Hors)/i.test(s) ? 'red'
      : 'orange';
    return pill(v, c);
  }

  function assetByTag(tag) {
    return db.assets.find(a => a.tag === tag || a.id === tag) || { id: tag, tag, name: tag, type: '', area: '', areaGroup: 'SITE', zone: '', criticality: 'B', components: [] };
  }

  function head(title, sub, actions = '') {
    return `<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${actions}</div></div>`;
  }

  function matchBlockAssets(blk) {
    const sig = [blk.tagPattern, (blk.zones || []).join('~'), (blk.equipTags || []).join('~'), blk.area, blk.zonesOnly ? 1 : 0].join('§');
    const hit = matchCache.get(blk.id);
    if (hit && hit.sig === sig) return hit.out;
    const out0 = matchBlockAssetsRaw(blk);
    matchCache.set(blk.id, { sig, out: out0 });
    return out0;
  }
  function matchBlockAssetsRaw(blk) {
    let rx = null;
    if (blk.tagPattern && !(blk.zonesOnly && (blk.zones || []).length)) {
      try { rx = new RegExp(blk.tagPattern, 'i'); } catch { rx = null; }
    }
    const zSet = new Set((blk.zones || []).map(z => z.toLowerCase()));
    const explicit = new Set((blk.equipTags || []).map(x => x.toUpperCase()));
    const out = db.assets.filter(a => {
      if (explicit.has(String(a.tag).toUpperCase())) return true;
      if (rx && rx.test(a.tag || '')) return true;
      if (zSet.size && zSet.has((a.zone || '').toLowerCase())) return true;
      return false;
    });
    const known = new Set(out.map(a => String(a.tag).toUpperCase()));
    (blk.equipTags || []).forEach(tg => { if (!known.has(tg.toUpperCase())) out.push({ tag: tg, name: '(TAG non référencé)', zone: '', areaGroup: blk.area }); });
    return out;
  }

  function computeNextDue(pm) {
    if (pm.periodicityType === 'Compteur (heures)') {
      const a = assetByTag(pm.assetTag);
      const dueAt = (Number(pm.lastCounter) || 0) + (Number(pm.hourInterval) || 500);
      const rem = dueAt - (Number(a.hoursRun) || 0);
      return { label: `${dueAt} h (${rem <= 0 ? 'DÉPASSÉ ' + Math.abs(rem) + 'h' : 'reste ' + rem + 'h'})`, overdue: rem <= 0, dueSoon: rem <= 150 };
    }
    if (pm.periodicityType === 'Conditionnelle') {
      return { label: 'Sur seuil / Conditionnel', overdue: false, dueSoon: false };
    }
    const days = Number(pm.intervalDays) || 7;
    const base = pm.lastDone || todayStr();
    const next = addDays(base, days);
    const today = todayStr();
    const soon = addDays(today, 7);
    return { label: fmt(next), date: next, overdue: next < today, dueSoon: next >= today && next <= soon };
  }

  function woCost(w) {
    const labor = (Number(w.duration) || 0) * (Number(w.laborRate) || 160);
    const parts = (w.partsUsed || []).reduce((s, p) => s + (Number(p.qty) || 0) * (Number(p.price) || 0), 0);
    return labor + parts + (Number(w.extraCost) || 0);
  }

  // Vrai QR Code (qrcode-generator, MIT, embarqué dans qrcode.js — fonctionne hors ligne), correction d'erreur M
  function svgQR(text, size = 96) {
    try {
      const q = qrcode(0, 'M'); q.addData(String(text)); q.make();
      const n = q.getModuleCount(), quiet = 4, tot = n + quiet * 2, cell = size / tot;
      let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${((c + quiet) * cell).toFixed(2)} ${((r + quiet) * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
      return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" style="background:#fff"><path d="${d}" fill="#000"/></svg>`;
    } catch (e) { return '<span class="small muted">QR indisponible</span>'; }
  }

  // ==================== VIEWS ====================

  function renderDashboard() {
    const eqCount = db.assets.filter(a => a.class === 'Equipment').length;
    const insCount = db.assets.filter(a => a.class === 'Instrumentation').length;
    const openDIs = db.requests.filter(r => !['Clôturée', 'Rejetée'].includes(r.status)).length;
    const wos = db.workorders;
    const doneWos = wos.filter(w => /(Terminé|Clôturé|Completed|Closed)/i.test(w.status)).length;
    const realRate = wos.length ? Math.round((doneWos / wos.length) * 100) : 0;
    const overduePM = db.pmTasks.filter(p => p.active && computeNextDue(p).overdue).length;
    const lowStock = db.parts.filter(p => p.qty <= p.min).length;
    const pendingReg = db.areaRegister.filter(r => r.status !== 'Validé').length;
    const cap = Number(db.settings.capacity) || 8;

    const loadBars = S.DAYS.map(d => {
      const dl = dayLoad(d.idx);
      const blocks = weekBlocks().filter(b => b.active && b.day === d.idx);
      const matched = new Set();
      blocks.forEach(b => matchBlockAssets(b).forEach(a => matched.add(a.tag)));
      const pct = dl.cap ? Math.min(100, Math.round((dl.hrs / dl.cap) * 100)) : 0;
      const cls = dl.hrs > dl.cap ? 'danger' : dl.cap && dl.hrs >= dl.cap * 0.85 ? 'warn' : '';
      return `<div class="load-card ${dl.hrs > dl.cap ? 'overload' : ''}">
        <div class="load-head"><span>${d.fr}</span><span>${dl.hrs.toFixed(1)} / ${dl.cap}h</span></div>
        <div class="progress-track"><div class="progress-fill ${cls}" style="width:${pct}%"></div></div>
        <div class="small muted">${blocks.length} tâches · ${matched.size} équipements</div>
      </div>`;
    }).join('');

    const areaCounts = ['GRA', 'SOL', 'STA', 'OSBL', 'SITE'].map(g => ({
      g,
      n: db.assets.filter(a => a.areaGroup === g).length
    }));

    return head(
      `Bonjour ${esc(db.settings.user)} · ${esc(db.settings.role)}`,
      `GMAO TSP3 · Référentiel unique, Plan Weekly flexible, Périodicité, Checklists FR/EN & DI/OT`,
      `<button class="btn btn-primary" data-act="generate-week">⚡ Générer les OT semaine</button>
       <button class="btn btn-amber" data-act="new-di">＋ Nouvelle DI</button>
       <button class="btn btn-outline" data-goto="weekly">Ouvrir Plan Weekly</button>`
    ) +
    `<div class="stats">
      <div class="stat-card"><div class="stat-label">Actifs / Assets</div><div class="stat-value">${db.assets.length}</div><div class="stat-meta">${eqCount} équipements · ${insCount} instruments</div></div>
      <div class="stat-card"><div class="stat-label">Plan Weekly / Réalisation</div><div class="stat-value">${realRate}%</div><div class="stat-meta">${doneWos} / ${wos.length} OT clôturés (cible ≥ 95%)</div></div>
      <div class="stat-card"><div class="stat-label">Demandes (DI) & Préventif</div><div class="stat-value">${openDIs} DI</div><div class="stat-meta">${overduePM} tâches périodiques en retard</div></div>
      <div class="stat-card"><div class="stat-label">Alertes Magasin & Périmètre</div><div class="stat-value">${lowStock + pendingReg}</div><div class="stat-meta">${lowStock} pièces sous mini · ${pendingReg} zones à confirmer</div></div>
    </div>

    <div class="card">
      <div class="section-head">
        <h2>Équilibrage de charge Weekly (Lundi – Samedi) · Capacité ${cap} h/jour</h2>
        <button class="btn btn-sm btn-outline" data-goto="weekly">Modifier le planning</button>
      </div>
      <div class="load-grid">${loadBars}</div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="section-head"><h2>Répartition du référentiel par Area</h2><button class="btn btn-sm btn-outline" data-goto="assets">Arbre équipements</button></div>
        <div class="control-list">
          ${areaCounts.map(x => `<div><span>${esc(x.g)}</span><strong>${x.n} actifs</strong></div>`).join('')}
          <div><span>Historique terrain importé</span><strong>${db.history.length} interventions (89 rapports)</strong></div>
        </div>
      </div>
      <div class="card">
        <div class="section-head"><h2>Alertes & Points de vigilance</h2><button class="btn btn-sm btn-outline" data-goto="operations">Voir Magasin & HSE</button></div>
        <div class="mini-list">
          <div class="mini-row">${pill('Sécurité LOTO', 'red')}<span>Aucun OT sous LOTO ne peut démarrer sans permis & consignation validés.</span></div>
          <div class="mini-row">${pill('AU / AU câble', 'orange')}<span>Aucun shunt d’arrêt d’urgence toléré. Test périodique tracé.</span></div>
          <div class="mini-row">${pill('Périmètre', 'blue')}<span>${pendingReg} points ouverts dans Area Register (HP7, Scrubber 3, FAN 1–16, BC56, BC10/12).</span></div>
          <div class="mini-row">${pill('Magasin', lowStock ? 'red' : 'green')}<span>${lowStock} article(s) sous le stock minimum.</span></div>
        </div>
      </div>
    </div>`;
  }

  function renderWeekly() {
    // Anciens identifiants d'onglets -> nouveaux
    const alias = { matrix: 'interactive', wos: 'consolidated', daily: 'consolidated', shift: 'consolidated', register: 'consolidated' };
    const tab = alias[subTabs.weekly] || subTabs.weekly || 'interactive';
    subTabs.weekly = tab;
    const tabsHtml = `<div class="tabs">
      <button class="tab-btn ${tab === 'interactive' ? 'active' : ''}" data-subtab="weekly:interactive">🗓 Planning interactif</button>
      <button class="tab-btn ${tab === 'print' ? 'active' : ''}" data-subtab="weekly:print">🖨 Document imprimable</button>
      <button class="tab-btn ${tab === 'consolidated' ? 'active' : ''}" data-subtab="weekly:consolidated">📊 Vue consolidée</button>
    </div>`;
    const body = tab === 'print' ? renderWeeklyPrint() : tab === 'consolidated' ? renderConsolidated() : renderWeeklyMatrix();
    return head(
      'Plan Weekly & Routines TSP3',
      'Planning interactif (construction), document imprimable A4 (diffusion) et vue consolidée de toutes les activités (OT, PM, routines, registre).',
      `<button class="btn btn-primary" data-act="new-block">＋ Ajouter un bloc / zone</button>
       <button class="btn btn-danger" data-act="new-corrective">＋ Tâche corrective</button>
       <button class="btn btn-amber" data-act="generate-week">⚡ Générer les OT semaine</button>
       <button class="btn btn-outline" data-act="export-weekly-csv">Exporter CSV</button>`
    ) + tabsHtml + body;
  }

    function renderWeeklyMatrix() {
    const start = weekStartStr();
    const all = weekBlocks();
    const locked = weekLocked();
    const totalHours = all.filter(b => b.active).reduce((s, b) => s + (Number(b.hours) || 0), 0);
    const totalBlocks = all.filter(b => b.active).length;
    const weekCap = S.DAYS.reduce((s, d) => s + dayLoad(d.idx).cap, 0);
    const todo = all.filter(b => b.active && !blockTechs(b).length).length;
    const shown = all.filter(blockMatches).length;
    const conf = detectConflicts();
    const compact = !!db.settings.weeklyCompact;

    const cell = (sl, d) => {
      const dateStr = addDays(start, d.idx);
      const L = slotLoad(sl.id, d.idx);
      if (sl.id === 'NORMAL' && d.idx === 6 && !L.blocks.length) return `<div class="board-cell lane-off" data-drop-day="6" data-drop-slot="NORMAL"><span class="small muted">Repos (dimanche)</span></div>`;
      const blocks = L.blocks.filter(blockMatches);
      const crew = sl.id === 'NORMAL' ? 'Équipe Normale' : (rotationTeams(sl.id, dateStr).map(crewName).join(', ') || '—');
      const chips = L.techs.map(n => { const h = techDayHours(n, d.idx); return `<span class="chip ${h > 8 ? 'chip-over' : ''}" title="Charge du jour : ${h} h">${esc(n)}${h ? ' · ' + h + 'h' : ''}</span>`; }).join('') || '<span class="small muted">aucun technicien de service</span>';
      return `<div class="board-cell lane-${sl.id}" data-drop-day="${d.idx}" data-drop-slot="${sl.id}">
        <div class="lane-head"><div><strong>${esc(crew)}</strong><br><span class="small muted">${esc(slotTime(sl.id, d.idx))}</span></div>${pill(L.hrs.toFixed(1) + '/' + L.cap + 'h', L.hrs > L.cap ? 'red' : 'gray')}</div>
        <div class="lane-techs" title="Personnel de service (non affecté d’office aux tâches)">${chips}</div>
        <div class="small muted lane-routine">↻ ${esc(planLabelOfRoutine(sl.id, d.idx))}</div>
        ${blocks.map(b => {
          const matched = matchBlockAssets(b);
          const names = blockTechs(b);
          const zonesTxt = (b.zones || []).length ? [...b.zones] : [...new Set(matched.map(a => a.zone).filter(Boolean))];
          return `<div class="zone-block ${b.type === 'Correctif' ? 'corrective' : ''} ${b.warning ? 'warning' : ''} ${selBlocks.has(b.id) ? 'selected' : ''} ${(conf.byRow.get('W:' + b.id) || []).length ? 'conflict' : ''}" draggable="true" data-block-id="${esc(b.id)}" style="${b.active ? '' : 'opacity:0.5'}">
            <div class="zone-block-top"><div class="zone-block-title">${srcBadge(blockSource(b))} ${esc(b.title)}</div>${pill(b.type || 'Préventif', TYPE_COLOR[b.type || 'Préventif'])}</div>
            <div class="zone-block-meta"><strong>${b.hours}h</strong> · ${esc(b.periodicity || '')} · ${b.loto ? 'LOTO' : 'sans LOTO'}${b.weekOf ? ' · <em>ponctuelle</em>' : ''}</div>
            <div class="zone-block-meta xtra">📍 ${esc(b.area)} · ${esc(zonesTxt.slice(0, 2).join(', ') || '—')}${zonesTxt.length > 2 ? ' +' + (zonesTxt.length - 2) : ''}</div>
            <div class="zone-block-meta">${names.length ? '👤 <strong>' + esc(names.join(', ')) + '</strong>' : '<span class="unassigned">⚠ technicien à affecter</span>'}</div>
            <details class="eq-list xtra"><summary>▦ ${matched.length} équipement(s)</summary><div class="eq-tags">${equipHtml(matched) || '—'}</div></details>
            ${(conf.byRow.get('W:' + b.id) || []).map(confLine).join('')}
            <div class="zone-block-meta xtra">${pill(blockPlanState(b), { 'Réalisé': 'green', 'En cours': 'blue', 'Planifié': 'teal', 'Non planifié': 'gray' }[blockPlanState(b)])}</div>
            <div class="zone-block-actions">
              <div>
                <button class="btn btn-xs btn-outline" data-move-block="${esc(b.id)}:-1" title="Jour précédent">◀</button><button class="btn btn-xs btn-outline" data-move-block="${esc(b.id)}:1" title="Jour suivant">▶</button><button class="btn btn-xs btn-outline" data-slot-block="${esc(b.id)}:-1" title="Poste précédent">▲</button><button class="btn btn-xs btn-outline" data-slot-block="${esc(b.id)}:1" title="Poste suivant">▼</button>
              </div>
              <div>
                <button class="btn btn-xs btn-outline" data-edit-techs="${esc(b.id)}" title="Changer les techniciens">👤</button><button class="btn btn-xs btn-outline xtra" data-dup-block="${esc(b.id)}" title="Dupliquer vers d’autres jours / postes">⧉</button><button class="btn btn-xs btn-outline xtra" data-block-assets="${esc(b.id)}" title="Voir les équipements">▦</button><button class="btn btn-xs btn-outline" data-edit-block="${esc(b.id)}" title="Modifier">✎</button>
              </div>
            </div>
          </div>`;
        }).join('') || `<div class="empty small">${L.blocks.length ? 'Aucune tâche ne correspond au filtre' : '—'}</div>`}
        <div class="cell-tools"><button class="btn btn-xs btn-outline cell-add" data-cell-add="${d.idx}:${sl.id}" title="Ajouter une tâche ici (jour et poste pré-remplis)">＋ tâche</button>
        <select class="cell-pm" data-cell-pm="${d.idx}:${sl.id}" title="Ajouter une tâche PM existante dans cette cellule"><option value="">＋ PM…</option>${db.pmTasks.filter(p => p.active !== false).map(p => `<option value="${esc(p.id)}">${esc(p.title.slice(0, 42))}</option>`).join('')}</select></div>
      </div>`;
    };

    return `<div class="card planning-toolbar">
      <div class="form-field"><label>Semaine du (lundi)</label><input class="field" id="weekStart" type="date" value="${start}"></div>
      <div class="form-field"><label>Modèle / Preset</label>
        <select class="field" id="presetSelect">
          <option value="TSP3_USER" ${db.settings.matrixPreset === 'TSP3_USER' ? 'selected' : ''}>Planning TSP3 (matrice Lun–Dim)</option>
          <option value="XLSM_DRAFT" ${db.settings.matrixPreset === 'XLSM_DRAFT' ? 'selected' : ''}>Draft Excel Week 1 (W01–W15)</option>
        </select>
      </div>
      <button class="btn btn-outline" data-act="apply-preset">Charger modèle</button>
      <button class="btn btn-primary" data-act="quick-add">⚡ Ajout rapide</button>
      <button class="btn btn-amber" data-act="auto-assign">👤 Affecter auto (${todo})</button>
      <button class="btn btn-outline" data-act="conf-settings" title="Masquer / régler les alertes">${db.settings.hideConflicts ? '🔕' : '🔔'} Alertes</button>
      <button class="btn btn-outline" data-act="undo" ${undoStack.length ? '' : 'disabled'} title="Ctrl+Z">↶ Annuler (${undoStack.length})</button>
      <button class="btn btn-outline" data-act="redo" ${redoStack.length ? '' : 'disabled'} title="Ctrl+Y">↷ Rétablir (${redoStack.length})</button>
      <button class="btn btn-outline" data-act="toggle-compact">${compact ? '▤ Vue détaillée' : '▥ Vue compacte'}</button>
      <button class="btn ${locked ? 'btn-danger' : 'btn-outline'}" data-act="toggle-lock">${locked ? '🔓 Déverrouiller' : '🔒 Verrouiller le plan'}</button>
      <div class="week-kpi"><strong>${totalBlocks}</strong><span>tâches actives</span></div>
      <div class="week-kpi"><strong>${totalHours.toFixed(1)} h</strong><span>charge / capacité ${weekCap} h</span></div>
      <div class="week-kpi"><strong style="color:${conf.list.length ? 'var(--red)' : 'var(--green)'}">${conf.list.length}</strong><span>conflit(s)</span></div>
      <div class="week-kpi"><strong style="color:${todo ? 'var(--red)' : 'var(--green)'}">${todo}</strong><span>sans technicien</span></div>
      ${locked ? `<span class="pill pill-red">🔒 Plan verrouillé le ${fmt(db.settings.locks[start].at)} — seules les modifications urgentes sont permises</span>` : '<span class="small muted">Ctrl+clic = sélection multiple · glisser-déposer · ◀ ▶ jour · ▲ ▼ poste · 👤 techniciens · ⧉ dupliquer</span>'}
    </div>
    <div id="selBar" class="card selbar" style="display:${selBlocks.size ? 'flex' : 'none'}">${selBarHtml()}</div>
    ${wkBar('matrix',
      wkSel('matrix', 'day', 'Tous les jours', S.DAYS.map(d => [d.idx, d.fr])) +
      wkSel('matrix', 'slot', 'Tous postes', S.SLOTS.map(s => [s.id, s.label])) +
      wkSel('matrix', 'type', 'Toutes natures', S.PLAN_TYPES) +
      wkSel('matrix', 'plan', 'Statut planification', PLAN_STATES) +
      wkSel('matrix', 'area', 'Toutes areas', areaList().map(a => [a.code, a.code])) +
      wkSel('matrix', 'team', 'Toutes équipes', db.teams) +
      wkSel('matrix', 'tech', 'Tous techniciens', techOptions()) +
      wkSel('matrix', 'loto', 'LOTO', [['1', 'Avec LOTO'], ['0', 'Sans LOTO']]) +
      wkSel('matrix', 'active', 'Actif / désactivé', [['1', 'Actifs'], ['0', 'Désactivés']]),
      shown, all.length)}
    <div class="board-wrap"><div class="board ${compact ? 'board-compact' : ''}">
      <div class="board-row board-headrow"><div class="board-corner">Poste ↓ · Jour →</div>${S.DAYS.map(d => { const dl = dayLoad(d.idx); return `<div class="board-dayhead"><div><strong>${d.fr}</strong><br><span class="small">${fmt(addDays(start, d.idx))}</span></div>${pill(dl.hrs.toFixed(1) + ' / ' + dl.cap + 'h', dl.hrs > dl.cap ? 'red' : dl.cap && dl.hrs >= dl.cap * 0.85 ? 'orange' : 'teal')}</div>`; }).join('')}</div>
      ${S.SLOTS.map(sl => `<div class="board-row"><div class="board-rowhead lane-${sl.id}"><strong>${esc(sl.label)}</strong><span>${esc(sl.id === 'NORMAL' ? 'Lun–Ven 08h–13h · 14h–17h' : sl.time)}</span>${sl.id === 'NORMAL' ? '<span>Sam 08h–12h</span>' : ''}</div>${S.DAYS.map(d => cell(sl, d)).join('')}</div>`).join('')}
    </div></div>`;
  }

  // ---------- Page imprimable (A4 paysage, en-tête avec logo répété sur chaque page) ----------
  // Options d'impression (db.settings.printOpts) : sections, orientation, format, routines, détail équipements
  const PRINT_DEFAULTS = { orient: 'landscape', format: 'full', routinesNormal: true, routinesShift: true, eqDetail: true, showQR: true, wm: 'auto', wmText: '', title: '', subtitle: '', showResp: true, showMeta: true, hiddenCols: [], colW: {}, hiddenRows: [], hideWOs: false, remarksText: '', footerNote: '', logoH: 46, logo2Pos: 'left' };
  function printOpts() {
    const o = db.settings.printOpts = db.settings.printOpts || {};
    for (const k in PRINT_DEFAULTS) if (o[k] === undefined) o[k] = structuredClone(PRINT_DEFAULTS[k]);   // complète les anciennes sauvegardes
    o.sections = { header: true, legend: true, rotation: true, days: true, summary: true, visa: true, remarks: true, ...(o.sections || {}) };
    return o;
  }
  // URL encodée dans le QR : vue consolidée filtrée sur la semaine
  function consUrl(ws) { return location.href.split('#')[0] + '#weekly/consolidated?week=' + ws; }
  // Équipements : TAG|TAG (compact) ou TAG + désignation courte (détail)
  function eqCellHtml(matched, detail) {
    if (!matched.length) return '—';
    if (detail && matched.length <= 15) return matched.map(a => `<span class="eqd"><strong>${esc(a.tag)}</strong> ${esc(String(a.name || '').split(' / ')[0].slice(0, 30))}</span>`).join('');
    return `<span class="ps-count">${matched.length}</span> ${equipHtml(matched)}`;
  }

  function renderWeeklyPrint() {
    const start = weekStartStr();
    const end = addDays(start, 6);
    const iso = isoWeek(start);
    const st = db.settings;
    const o = printOpts();
    const sec = o.sections;
    const resp = st.responsibles || DEFAULT_RESPONSIBLES;
    const f = wkF.print || {};
    const ref = `${st.factory || 'TSP3'}-WK-${iso.year}-W${String(iso.week).padStart(2, '0')}`;
    const lock = (st.locks || {})[start];
    const perPage = st.printPerPage !== false;

    const hid = new Set(o.hiddenRows || []), hc = new Set(o.hiddenCols || []);
    const COLS = [['chk', '✓'], ['n', 'N°'], ['type', 'Nature'], ['task', 'Tâche'], ['area', 'Area · Sous-zone'], ['eq', `Équipements concernés (${o.eqDetail ? 'TAG + désignation' : 'par genre'})`], ['h', 'Durée'], ['tech', 'Technicien(s)'], ['sig', 'Signature technicien(s)']];
    const vcols = COLS.filter(c => !hc.has(c[0]));
    const DEF_W = { chk: 3, n: 3, type: 7, task: 17, area: 10, eq: 28, h: 5, tech: 11, sig: 14 };
    const cw = o.colW || {};
    const wOf = id => { const v = parseFloat(cw[id]); return v > 0 ? v : DEF_W[id]; };
    const wTot = vcols.reduce((t, c) => t + wOf(c[0]), 0) || 1;
    const widthCss = vcols.map(c => ` .ps-table th.c-${c[0]}{width:${(wOf(c[0]) * 100 / wTot).toFixed(2)}%}`).join('');
    const vis = { s: 0, d: 0 };
    const isOff = k => (o.hideWOs && k.startsWith('O:')) || hid.has(start + '|' + k);
    const dayBlocks = (d, slotId) => weekBlocks().filter(b => b.active && b.day === d && (b.slot || 'NORMAL') === slotId && blockMatchesTab(b, 'print'));
    const extraWos = (dateStr, slotId) => db.workorders.filter(w => w.planned === dateStr && !w.blockId && slotIdOfLabel(w.shift) === slotId)
      .filter(w => (!f.type || (w.type || '').startsWith(f.type)) && (!f.tech || (w.tech || '').includes(f.tech)) && wkHit('print', w));
    const namesHtml = n => n.length ? n.map(esc).join('<br>') : '<em class="ps-todo">À affecter</em>';
    const sigHtml = n => Array(Math.max(1, n.length)).fill('<div class="ps-sigline"></div>').join('');
    // Ligne du plan : k = clé stable (masquage), extra = boutons d'édition à l'écran uniquement
    const row = (i, type, task, area, eq, hrs, names, k, extra = '') => {
      const off = isOff(k); if (!off) vis.s++;
      const cell = { chk: '<td class="pc-chk ps-chk"><span class="ps-box"></span></td>', n: `<td class="pc-n ps-n">${i}</td>`, type: `<td class="pc-type ps-type">${esc(type)}</td>`, task: `<td class="pc-task">${task}</td>`, area: `<td class="pc-area">${area}</td>`, eq: `<td class="pc-eq ps-eq">${eq}</td>`, h: `<td class="pc-h ps-c">${hrs}</td>`, tech: `<td class="pc-tech ps-tech">${namesHtml(names)}</td>`, sig: `<td class="pc-sig ps-sig">${sigHtml(names)}</td>` };
      const ctl = `<td class="ps-noprint ps-ctl"><button class="btn btn-xs ${off ? 'btn-primary' : 'btn-outline'}" data-ps-hide="${esc(k)}" title="${off ? 'Réafficher dans l’impression' : 'Ne pas imprimer cette ligne'}">${off ? '↺' : '🙈'}</button>${extra}</td>`;
      return `<tr class="${off ? 'ps-off' : ''}">${ctl}${vcols.map(c => cell[c[0]]).join('')}</tr>`;
    };

    // Routines (NR01–NR07 / routines de poste) : une ligne récapitulative par poste et par jour
    const routineRow = (i, slotId, d, dateStr) => {
      const techs = slotTechs(slotId, dateStr);
      let list = [];
      if (slotId === 'NORMAL') { if (d > 5 || !o.routinesNormal) return ''; list = db.dailyNormal.map(r => `${r.id} ${r.task.split(' / ')[0]}`); }
      else { if (!o.routinesShift) return ''; list = db.shiftRoutine.filter(r => slotIdOfLabel(r.shift) === slotId).map(r => r.task.split(' / ')[0]); }
      if ((f.type && f.type !== 'Routine') || f.area) return '';
      if (f.tech && !techs.includes(f.tech)) return '';
      if (f.q && !list.join(' ').toLowerCase().includes(f.q.toLowerCase()) && !'routine'.includes(f.q.toLowerCase())) return '';
      return row(i, 'Routine', `<strong>Routine ${slotId === 'NORMAL' ? 'quotidienne NR01–NR07' : esc(slotById(slotId).label)}</strong><div class="ps-small">${list.map(esc).join(' · ')}</div>`, '—', 'Équipements de la zone du jour', '—', techs, `R:${slotId}:${d}`);
    };

    const days = S.DAYS.filter(d => f.day === undefined || f.day === '' || String(d.idx) === String(f.day)).map(d => {
      const dateStr = addDays(start, d.idx);
      let n = 0; vis.d = 0;
      const slots = S.SLOTS.filter(sl => !f.slot || f.slot === sl.id).map(sl => {
        if (sl.id === 'NORMAL' && d.idx === 6) return '';
        vis.s = 0;
        const L = slotLoad(sl.id, d.idx);
        const bl = dayBlocks(d.idx, sl.id).sort((a, b) => S.PLAN_TYPES.indexOf(a.type || 'Préventif') - S.PLAN_TYPES.indexOf(b.type || 'Préventif'));
        const wos = extraWos(dateStr, sl.id);
        const rows = bl.map(b => {
          const matched = matchBlockAssets(b);
          const zonesTxt = (b.zones || []).length ? [...b.zones] : [...new Set(matched.map(a => a.zone).filter(Boolean))];
          return row(++n, b.type || 'Préventif', `${srcBadge(blockSource(b))} <strong>${esc(b.title)}</strong>${b.loto ? ' <span class="ps-loto">LOTO</span>' : ''}<div class="ps-small">${esc((b.scopes || []).join(' · '))}</div>`,
            `<strong>${esc(b.area)}</strong><div class="ps-small">${esc(zonesTxt.slice(0, 6).join(', ') || '—')}${zonesTxt.length > 6 ? ' +' + (zonesTxt.length - 6) : ''}</div>`,
            eqCellHtml(matched, o.eqDetail), b.hours + ' h', blockTechs(b), 'W:' + b.id, `<button class="btn btn-xs btn-outline" data-edit-block="${esc(b.id)}" title="Modifier">✎</button>`);
        }).join('') + wos.map(w => {
          const a = assetByTag(w.equipment) || {};
          return row(++n, (w.type || '').split(' / ')[0], `${srcBadge('O')} <strong>${esc(w.title)}</strong><div class="ps-small">${esc(w.id)}</div>`, `<strong>${esc(a.areaGroup || '—')}</strong><div class="ps-small">${esc(a.zone || '')}</div>`, o.eqDetail ? `<span class="eqd"><strong>${esc(w.equipment)}</strong> ${esc(String(a.name || '').split(' / ')[0].slice(0, 30))}</span>` : esc(w.equipment), (w.duration || '') + ' h', (w.tech || '').split(',').map(x => x.trim()).filter(Boolean), 'O:' + w.id, `<button class="btn btn-xs btn-outline" data-edit-wo="${esc(w.id)}" title="Modifier">✎</button><button class="btn btn-xs btn-danger" data-del-wo="${esc(w.id)}" title="Supprimer cet OT">🗑</button>`);
        }).join('') + routineRow(++n, sl.id, d.idx, dateStr);
        if (!rows.trim()) return '';
        const crew = sl.id === 'NORMAL' ? 'Équipe Normale' : rotationTeams(sl.id, dateStr).map(crewName).join(', ');
        vis.d += vis.s;
        return `<tr class="ps-slot ${vis.s ? '' : 'ps-off'}"><td colspan="${vcols.length + 1}"><strong>${esc(sl.label.toUpperCase())}</strong> · ${esc(slotTime(sl.id, d.idx))} &nbsp;|&nbsp; ${esc(crew)} en service : ${esc(L.techs.join(', ') || '—')} &nbsp;|&nbsp; Charge <strong>${L.hrs.toFixed(1)} h</strong> / ${L.cap} h</td></tr>${rows}`;
      }).join('');
      if (!slots) return '';
      return `<section class="ps-day ${perPage ? 'pb' : ''} ${vis.d ? '' : 'ps-off'}"><h2>${d.fr.toUpperCase()} ${fmt(dateStr)} <span>${d.en}</span></h2>
        <table class="ps-table"><thead><tr><th class="ps-noprint ps-ctl"></th>${vcols.map(c => `<th class="pc-${c[0]} c-${c[0]}">${c[1]}</th>`).join('')}</tr></thead><tbody>${slots}</tbody></table></section>`;
    }).join('');

    // Format « référence » : 1 page jour × poste × tâches
    const reference = `<section class="ps-day"><h2>PLAN DE RÉFÉRENCE — SEMAINE ${iso.week}</h2><table class="ps-table ps-ref"><thead><tr><th style="width:62px">Poste</th>${S.DAYS.map(d => `<th>${d.short} ${fmt(addDays(start, d.idx)).slice(0, 5)}</th>`).join('')}</tr></thead><tbody>${S.SLOTS.map(sl => `<tr><td><strong>${esc(sl.label)}</strong><div class="ps-small">${esc(sl.id === 'NORMAL' ? '08–17h' : sl.time)}</div></td>${S.DAYS.map(d => {
      const bl = dayBlocks(d.idx, sl.id);
      return `<td>${bl.map(b => `<div class="ps-refitem">☐ <strong>${esc(b.title.slice(0, 34))}</strong> <span class="ps-small">${b.hours}h · ${esc(blockTechs(b).map(x => x.split(' ')[0]).join(', ') || 'à affecter')}</span></div>`).join('') || '<span class="ps-small">—</span>'}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></section>`;

    const summary = `<table class="ps-table ps-sum"><thead><tr><th>Jour</th>${S.SLOTS.map(s => `<th>${esc(s.label)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${S.DAYS.map(d => {
      const dl = dayLoad(d.idx);
      return `<tr><td><strong>${d.short}</strong> ${fmt(addDays(start, d.idx))}</td>${S.SLOTS.map(s => { const L = slotLoad(s.id, d.idx); return `<td class="ps-c">${L.base || s.id !== 'NORMAL' ? L.hrs.toFixed(1) + ' / ' + L.cap + ' h' : '—'}</td>`; }).join('')}<td class="ps-c"><strong>${dl.hrs.toFixed(1)} / ${dl.cap} h</strong></td></tr>`;
    }).join('')}</tbody></table>`;
    const rotRow = `<div class="ps-rot">${S.DAYS.map(d => { const ds = addDays(start, d.idx); const g = p => rotationTeams(p, ds).map(crewName).join('+') || '–'; return `<span><strong>${d.short}</strong> P1:${esc(g('S1'))} P2:${esc(g('S2'))} P3:${esc(g('S3'))} Repos:${esc(g('R'))}</span>`; }).join('')}</div>`;

    const chk = (k, label) => `<label class="small tp-item"><input type="checkbox" data-po="sec:${k}" ${sec[k] ? 'checked' : ''}> ${label}</label>`;
    const toolbar = `<div class="card ps-noprint print-options">
        <div class="planning-toolbar" style="padding:0;border:0;box-shadow:none">
          <div class="form-field"><label>Semaine du (lundi)</label><input class="field" id="weekStart" type="date" value="${start}"></div>
          <div class="form-field"><label>Logo (haut gauche, répété sur chaque page)</label><input class="field" id="logoFile" type="file" accept="image/*"></div>
          ${st.logo ? '<button class="btn btn-sm btn-outline" data-act="remove-logo">Retirer le logo</button>' : ''}
          <div class="form-field"><label>Orientation A4</label><select class="field" data-po="orient"><option value="landscape" ${o.orient === 'landscape' ? 'selected' : ''}>Paysage</option><option value="portrait" ${o.orient === 'portrait' ? 'selected' : ''}>Portrait</option></select></div>
          <div class="form-field"><label>Format</label><select class="field" data-po="format"><option value="full" ${o.format === 'full' ? 'selected' : ''}>Complet (détail par jour)</option><option value="summary" ${o.format === 'summary' ? 'selected' : ''}>Référence (1 page synthèse)</option></select></div>
          <button class="btn btn-sm btn-outline" data-act="print-settings">✎ Usine & responsables</button>
          <button class="btn btn-primary" data-act="print">🖨 Imprimer / PDF</button>
        </div>
        <div class="small" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:4px 14px"><strong>Sections :</strong>${chk('header', 'En-tête')}${chk('legend', 'Légende')}${chk('rotation', 'Rotation équipes')}${chk('days', 'Jours')}${chk('summary', 'Synthèse charge')}${chk('visa', 'Visa')}${chk('remarks', 'Remarques')}
          <label class="small tp-item"><input type="checkbox" id="printPerPage" ${perPage ? 'checked' : ''}> Un jour par page</label>
          <label class="small tp-item"><input type="checkbox" data-po="routinesNormal" ${o.routinesNormal ? 'checked' : ''}> Routines quotidiennes</label>
          <label class="small tp-item"><input type="checkbox" data-po="routinesShift" ${o.routinesShift ? 'checked' : ''}> Routines de poste</label>
          <label class="small tp-item"><input type="checkbox" data-po="eqDetail" ${o.eqDetail ? 'checked' : ''}> Équipements : TAG + désignation</label></div>
        <details class="po-more" open><summary><strong>Personnalisation du document</strong></summary>
        <div class="planning-toolbar" style="padding:6px 0;border:0;box-shadow:none;flex-wrap:wrap">
          <div class="form-field"><label>Titre du document</label><input class="field" data-po="title" value="${esc(o.title)}" placeholder="PLAN HEBDOMADAIRE DE MAINTENANCE — ${esc(st.factory || 'TSP3')}"></div>
          <div class="form-field"><label>Sous-titre</label><input class="field" data-po="subtitle" value="${esc(o.subtitle)}" placeholder="(optionnel)"></div>
          <div class="form-field"><label>Filigrane</label><select class="field" data-po="wm"><option value="auto" ${o.wm === 'auto' ? 'selected' : ''}>Auto (BROUILLON / DIFFUSABLE)</option><option value="none" ${o.wm === 'none' ? 'selected' : ''}>Aucun</option><option value="custom" ${o.wm === 'custom' ? 'selected' : ''}>Texte personnalisé</option></select></div>
          ${o.wm === 'custom' ? `<div class="form-field"><label>Texte du filigrane</label><input class="field" data-po="wmText" value="${esc(o.wmText)}"></div>` : ''}
          <div class="form-field"><label>2ᵉ logo</label><input class="field" id="logo2File" type="file" accept="image/*"></div>
          ${st.logo2 ? `<button class="btn btn-sm btn-outline" data-act="remove-logo2">Retirer le 2ᵉ logo</button><div class="form-field"><label>Position 2ᵉ logo</label><select class="field" data-po="logo2Pos"><option value="left" ${o.logo2Pos === 'left' ? 'selected' : ''}>À côté du logo (gauche)</option><option value="right" ${o.logo2Pos === 'right' ? 'selected' : ''}>À droite</option></select></div>` : ''}
          <div class="form-field"><label>Hauteur des logos (px)</label><input class="field" type="number" min="20" max="120" data-po="logoH" value="${esc(o.logoH)}" style="width:80px"></div>
          <div class="form-field"><label>Note de bas de page</label><input class="field" data-po="footerNote" value="${esc(o.footerNote)}"></div>
          <div class="form-field"><label>Texte pré-rempli des remarques</label><input class="field" data-po="remarksText" value="${esc(o.remarksText)}"></div>
        </div>
        <div class="small" style="display:flex;flex-wrap:wrap;gap:4px 14px"><strong>Éléments :</strong>
          <label class="small tp-item"><input type="checkbox" data-po="showQR" ${o.showQR ? 'checked' : ''}> Code QR</label>
          <label class="small tp-item"><input type="checkbox" data-po="showResp" ${o.showResp ? 'checked' : ''}> Responsables sous le titre</label>
          <label class="small tp-item"><input type="checkbox" data-po="showMeta" ${o.showMeta ? 'checked' : ''}> Bloc semaine / référence</label>
          <label class="small tp-item"><input type="checkbox" data-po="hideWOs" ${o.hideWOs ? 'checked' : ''}> Ne pas imprimer les OT hors plan</label></div>
        <div class="small" style="display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:4px"><strong>Colonnes imprimées :</strong>${COLS.map(c => `<label class="small tp-item"><input type="checkbox" data-po-col="${c[0]}" ${hc.has(c[0]) ? '' : 'checked'}> ${esc(c[1].replace(/ \(.*/, ''))}</label>`).join('')}</div>
        <div class="small" style="display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px;align-items:center"><strong>Largeur des colonnes (%) :</strong>${vcols.map(c => `<label class="small tp-item" title="Largeur relative — le total est ramené automatiquement à 100 %">${esc(c[1].replace(/ \(.*/, ''))} <input type="number" min="1" max="80" step="1" style="width:56px" data-po-w="${c[0]}" value="${(wOf(c[0]) * 100 / wTot).toFixed(0)}"></label>`).join('')}<button class="btn btn-sm" id="colWReset" type="button">↺ Largeurs par défaut</button></div>
        <div class="small" style="margin-top:4px">Lignes : survolez le plan ci-dessous — <strong>🙈</strong> = ne pas imprimer la ligne, <strong>↺</strong> = la réafficher, <strong>✎</strong> modifier, <strong>🗑</strong> supprimer un OT. ${hid.size ? `<button class="btn btn-xs btn-outline" data-act="ps-show-all">Réafficher tout (${hid.size} masquée(s))</button>` : ''}</div>
        </details>
        <div class="small muted" style="margin-top:4px">Astuce : « Imprimer / PDF » → choisir « Enregistrer au format PDF ». Numérotation « Page X / Y » dans le pied de page (Chrome / Edge récents). Chaque impression enregistre un instantané horodaté dans le journal d’audit.</div>
      </div>
      <div class="ps-noprint">${wkBar('print',
        wkSel('print', 'day', 'Tous les jours', S.DAYS.map(d => [d.idx, d.fr])) +
        wkSel('print', 'slot', 'Tous postes', S.SLOTS.map(s => [s.id, s.label])) +
        wkSel('print', 'type', 'Toutes natures', S.PLAN_TYPES) +
        wkSel('print', 'area', 'Toutes areas', areaList().map(a => [a.code, a.code])) +
        wkSel('print', 'tech', 'Tous techniciens', techOptions()),
        weekBlocks().filter(b => b.active && blockMatchesTab(b, 'print')).length, weekBlocks().filter(b => b.active).length)}</div>`;

    return `<style id="pageStyle">@page { size: A4 ${o.orient}; margin: 8mm; @bottom-right { content: "Page " counter(page) " / " counter(pages); font-size: 8pt; color: #475569; } }${[...hc].map(c => ` .ps-table .pc-${c}{display:none}`).join('')}${widthCss}</style>` + toolbar + `
      <div class="print-sheet ${o.orient}">
        ${o.wm === 'none' ? '' : `<div class="ps-watermark ${lock || o.wm === 'custom' ? 'ok' : ''}">${o.wm === 'custom' ? esc(o.wmText) : lock ? 'VERSION DIFFUSABLE' : 'BROUILLON'}</div>`}
        <table class="ps-page">
          ${sec.header ? `<thead><tr><td>
            <div class="ps-head">
              <div class="ps-logo ps-logos">${st.logo ? `<img src="${st.logo}" alt="logo" style="height:${+o.logoH || 46}px">` : (st.logo2 && o.logo2Pos === 'left' ? '' : '<span>LOGO</span>')}${st.logo2 && o.logo2Pos !== 'right' ? `<img src="${st.logo2}" alt="logo 2" style="height:${+o.logoH || 46}px">` : ''}</div>
              <div class="ps-title"><h1>${esc(o.title || `PLAN HEBDOMADAIRE DE MAINTENANCE — ${st.factory || 'TSP3'}`)}</h1>${o.subtitle ? `<div class="ps-sub">${esc(o.subtitle)}</div>` : ''}${o.showResp ? `<div>Responsables : ${resp.map(r => `<strong>${esc(r.name)}</strong>`).join(' · ')}</div>` : ''}</div>
              ${o.showMeta ? `<div class="ps-meta"><div><strong>Semaine ${iso.week}</strong> / ${iso.year} · ${fmt(start)} → ${fmt(end)}</div><div>Réf. ${esc(ref)}</div><div>${lock ? '🔒 Verrouillé le ' + fmt(lock.at) : (o.wm === 'none' ? '' : 'Brouillon')} · Édité le ${fmt(todayStr())}</div></div>` : '<div></div>'}
              <div class="ps-qr ps-logos2" title="Vue consolidée de la semaine">${st.logo2 && o.logo2Pos === 'right' ? `<img src="${st.logo2}" alt="logo 2" style="height:${+o.logoH || 46}px">` : ''}${o.showQR ? svgQR(consUrl(start), 74) : ''}</div>
            </div>
          </td></tr></thead>` : ''}
          <tbody><tr><td>
            ${sec.legend ? `<div class="ps-legend"><span><strong>Normal</strong> Lun–Ven 08h–13h &amp; 14h–17h · Sam 08h–12h</span>${S.SLOTS.slice(1).map(s => `<span><strong>${esc(s.label)}</strong> ${s.time}</span>`).join('')}<span>☐ à cocher à la réalisation · signature de chaque technicien</span></div>` : ''}
            ${sec.rotation ? rotRow : ''}
            ${sec.days ? (o.format === 'summary' ? reference : (days || '<p class="empty">Aucune tâche pour ces critères.</p>')) : ''}
            ${sec.summary ? `<section class="ps-day"><h2>Synthèse de charge (heures planifiées / capacité)</h2>${summary}</section>` : ''}
            <section class="ps-foot">
              ${sec.remarks ? `<div class="ps-remarks"><strong>Remarques / Correctifs ajoutés en cours de semaine :</strong>${o.remarksText ? '<div>' + esc(o.remarksText) + '</div>' : ''}</div>` : ''}
              ${o.footerNote ? `<div class="ps-footnote">${esc(o.footerNote)}</div>` : ''}
              ${sec.visa ? `<div class="ps-sign">${resp.map(r => `<div><div class="ps-signname"><strong>${esc(r.name)}</strong> — ${esc(r.role)}</div><div class="ps-signbox">Visa / Date</div></div>`).join('')}</div>` : ''}
            </section>
          </td></tr></tbody>
        </table>
      </div>`;
  }

  // Instantané horodaté du plan dans le journal d'audit (preuve de diffusion)
  function snapshotPlan() {
    const ws = weekStartStr();
    const snap = { week: ws, locked: !!(db.settings.locks || {})[ws], at: new Date().toISOString(), blocks: weekBlocks().filter(b => b.active).map(b => ({ id: b.id, day: b.day, slot: b.slot || 'NORMAL', title: b.title, hours: b.hours, type: b.type || 'Préventif', techs: blockTechs(b) })) };
    audit('Impression du plan hebdomadaire', `Semaine ${ws} · ${snap.blocks.length} tâches · ${snap.locked ? 'VERSION DIFFUSABLE' : 'BROUILLON'}`);
    db.audit[0].snap = snap;
    let c = 0; db.audit.forEach(e => { if (e.snap && ++c > 10) delete e.snap; });   // on garde les 10 derniers instantanés
    save();
  }

  // ==================== VUE CONSOLIDÉE (Partie D) ====================
    const CONF_KINDS = { double: 'Même technicien sur plusieurs tâches (jour / poste)', loto: 'LOTO sans permis validé', overload: 'Surcharge horaire', rest: 'Travail un jour de repos', cert: 'Habilitation expirée' };
  function confKind(m) { return /LOTO/.test(m) ? 'loto' : /affecté à/.test(m) ? 'double' : /Surcharge/.test(m) ? 'overload' : /repos/.test(m) ? 'rest' : 'cert'; }
  const confLine = m => `<div class="conf-line">⚠ ${esc(m)} <button class="btn btn-xs btn-outline" data-conf-ign="${confKind(m)}" title="Masquer ce type d’alerte">✕</button></div>`;
  // Réglage des alertes : tout masquer ou ignorer certains types
  function openConfSettings() {
    const st = db.settings, ign = st.ignoreConf || {};
    modal('⚠ Alertes de conflits', `<label class="small"><input type="checkbox" id="cfAll" ${st.hideConflicts ? 'checked' : ''}> <strong>Masquer toutes les alertes</strong></label><hr>
      <p class="small muted">Ou masquer seulement certains types :</p>
      ${Object.entries(CONF_KINDS).map(([k, l]) => `<label class="small" style="display:block"><input type="checkbox" data-cfk="${k}" ${ign[k] ? 'checked' : ''}> Masquer : ${esc(l)}</label>`).join('')}`, () => {
      st.hideConflicts = $('#cfAll').checked; st.ignoreConf = {};
      $$('[data-cfk]').forEach(c => { if (c.checked) st.ignoreConf[c.dataset.cfk] = true; });
      audit('Alertes de conflits', st.hideConflicts ? 'toutes masquées' : Object.keys(st.ignoreConf).join(',') || 'toutes visibles'); save(); render(); return true;
    });
  }
  const CONS_DONE = /Réalis|Termin|Clôtur|Completed|Closed|Validé|^OK$|N\/A/i;
  const CONS_SRC = [['W', 'W · Weekly'], ['P', 'P · PM'], ['RN', 'R · Routine Normal'], ['RP', 'R · Routine Poste'], ['O', 'O · Ordres de travail'], ['Z', 'Z · Registre non validé']];
  const CONS_BADGE = { W: 'W', C: 'C', P: 'P', RN: 'RN', RP: 'RP', O: 'O', Z: 'Z' };
  const NR_STATES = ['Open', 'OK', 'Anomalie', 'N/A'];
  const slotLabelOf = id => (S.SLOTS.find(s => s.id === id) || { label: id }).label;

  /** Construit toutes les lignes de la semaine courante (6 sources) */
  function consRows() {
    const ws = weekStartStr(), we = addDays(ws, 6), today = todayStr();
    const conf = detectConflicts().byRow;
    const rows = [];
    const push = r => {
      r.date = r.date || addDays(ws, r.day);
      r.techs = (r.techs || []).filter(Boolean);
      r.assets = r.assets || [];
      r.conflicts = conf.get(r.key) || [];
      r.late = r.date < today && !CONS_DONE.test(r.status || '') && !/^R[NP]$/.test(r.src);   // les routines quotidiennes ne sont pas « en retard »
      rows.push(r);
    };
    weekBlocks().filter(b => b.active).forEach(b => {
      const code = blockSource(b);
      push({ src: code === 'RN' ? 'RN' : code === 'P' ? 'P' : 'W', badge: code, key: 'W:' + b.id, id: b.id, kind: 'block', day: b.day, slot: b.slot || 'NORMAL', area: b.area || '', zone: (b.zones || []).join(', '), title: b.title, techs: blockTechs(b), dur: +b.hours || 0, status: blockPlanState(b), trade: b.trade || '', team: b.team || '', type: b.type || '', validator: b.validator || '', assets: matchBlockAssets(b) });
    });
    db.pmTasks.filter(p => p.active !== false && !weekBlocks().some(b => b.pmId === p.id)).forEach(p => {
      const nd = computeNextDue(p); if (!nd.date || nd.date > we) return;
      const date = nd.date < ws ? ws : nd.date;
      push({ src: 'P', badge: 'P', key: 'P:' + p.id, id: p.id, kind: 'pm', day: daysBetween(ws, date), date, slot: 'NORMAL', area: p.area || '', zone: p.zone || '', title: `${p.title} (${p.assetTag || ''})`, techs: (p.techs || []).slice(), dur: +p.duration || 0, status: nd.overdue ? 'En retard' : 'Planifié', trade: p.trade || '', team: p.team || '', type: 'Préventif', validator: p.validator || '', assets: p.assetTag ? [{ tag: p.assetTag }] : [] });
    });
    db.dailyNormal.forEach(r => { for (let d = 0; d < 6; d++) push({ src: 'RN', badge: 'RN', key: `RN:${r.id}:${d}`, id: r.id, kind: 'rn', day: d, slot: 'NORMAL', area: 'SITE', zone: '', title: r.task, techs: r.owner && !/Équipe Normale/i.test(r.owner) ? [r.owner] : [], dur: 0.5, status: (r.days || [])[d] || 'Open', trade: 'Routine', team: 'Normale', type: 'Routine', validator: '' }); });
    db.shiftRoutine.forEach(r => { for (let d = 0; d < 7; d++) push({ src: 'RP', badge: 'RP', key: `RP:${r.id}:${d}`, id: r.id, kind: 'rp', day: d, slot: slotIdOfLabel(r.shift), area: r.area || 'SITE', zone: '', title: `${r.seq || ''} ${r.task}`.trim(), techs: r.owner ? [r.owner] : [], dur: 0.25, status: (r.days || [])[d] || 'Open', trade: r.trade || '', team: r.shift, type: 'Routine', validator: '' }); });
    db.workorders.filter(w => w.planned >= ws && w.planned <= we && !w.blockId).forEach(w => push({ src: 'O', badge: 'O', key: 'O:' + w.id, id: w.id, kind: 'wo', day: daysBetween(ws, w.planned), date: w.planned, slot: slotIdOfLabel(w.shift), area: (db.assets.find(a => a.tag === w.equipment) || {}).areaGroup || '', zone: (db.assets.find(a => a.tag === w.equipment) || {}).zone || '', title: `${w.id} · ${w.title} (${w.equipment || ''})`, techs: (w.tech || '').split(',').map(x => x.trim()).filter(Boolean), dur: +w.duration || 0, status: w.status || '', trade: w.trade || '', team: w.team || '', type: w.type || '', validator: w.validator || '', assets: w.equipment ? [{ tag: w.equipment }] : [] }));
    db.areaRegister.filter(r => r.status !== 'Validé').forEach(r => { const di = Math.max(0, S.DAYS.findIndex(d => d.fr === r.day)); push({ src: 'Z', badge: 'Z', key: 'Z:' + r.id, id: r.id, kind: 'reg', day: di, slot: 'NORMAL', area: r.area || '', zone: r.subarea || '', title: `${r.id} · ${r.scope}`, techs: [], dur: 0, status: r.status || 'À confirmer', trade: '', team: '', type: 'Registre', validator: '' }); });
    return rows;
  }
  const consVal = k => (wkF.cons || {})[k] || '';
  function consFilter(rows) {
    const f = wkF.cons || {};
    return rows.filter(r =>
      (!f.src || r.src === f.src) && (f.day === undefined || f.day === '' || String(r.day) === String(f.day)) && (!f.slot || r.slot === f.slot) &&
      (!f.area || r.area === f.area) && (!f.zone || r.zone.includes(f.zone)) && (!f.tech || r.techs.includes(f.tech)) && (!f.status || r.status === f.status) &&
      (!f.trade || r.trade === f.trade) && (!f.team || r.team === f.team) && (!f.type || r.type === f.type) && (!f.validator || r.validator === f.validator) &&
      (!f.late || r.late) && (!f.notech || (!r.techs.length && !/^(Z|RN|RP)$/.test(r.src))) && (!f.conflict || r.conflicts.length) &&
      wkHit('cons', { t: r.title, a: r.area, z: r.zone, te: r.techs, k: r.id }));
  }
  function consSort(rows) {
    const k = consUI.sortKey, dir = consUI.dir;
    const g = consUI.group;
    const val = (r, key) => key === 'day' ? r.day * 10 + S.SLOTS.findIndex(s => s.id === r.slot) : key === 'slot' ? S.SLOTS.findIndex(s => s.id === r.slot) : key === 'tech' ? r.techs.join(',') : key === 'dur' ? r.dur : (r[key] ?? '');
    const cmp = (a, b, key, d) => { const x = val(a, key), y = val(b, key); return (x < y ? -1 : x > y ? 1 : 0) * d; };
    return rows.slice().sort((a, b) => (g ? cmp(a, b, g === 'techs' ? 'tech' : g, 1) : 0) || cmp(a, b, k, dir) || cmp(a, b, 'day', 1));
  }
  function consGroupKey(r, g) { return g === 'day' ? S.DAYS[r.day].fr : g === 'slot' ? slotLabelOf(r.slot) : g === 'area' ? r.area || '—' : g === 'tech' ? (r.techs.join(', ') || '— sans technicien —') : g === 'src' ? (SRC_LABEL[r.src] || r.src) : ''; }
  function consActions(r) {
    const e = esc(r.id);
    if (r.kind === 'block') return `<button class="btn btn-xs btn-outline" data-edit-block="${e}" title="Modifier">✎</button><button class="btn btn-xs btn-outline" data-dup-block="${e}" title="Dupliquer">⧉</button><button class="btn btn-xs btn-danger" data-cons-del="block:${e}" title="Supprimer">🗑</button>`;
    if (r.kind === 'pm') return `<button class="btn btn-xs btn-outline" data-edit-pm="${e}" title="Modifier">✎</button><button class="btn btn-xs btn-outline" data-cons-pm2wo="${e}" title="Créer l’OT">→OT</button><button class="btn btn-xs btn-danger" data-cons-del="pm:${e}" title="Supprimer">🗑</button>`;
    if (r.kind === 'rn') return `<button class="btn btn-xs btn-outline" data-cons-cycle="rn:${e}:${r.day}" title="Changer le statut">⟳</button><button class="btn btn-xs btn-outline" data-cons-rtedit="rn:${e}" title="Modifier">✎</button><button class="btn btn-xs btn-danger" data-cons-del="rn:${e}" title="Supprimer la routine">🗑</button>`;
    if (r.kind === 'rp') return `<button class="btn btn-xs btn-outline" data-cons-cycle="rp:${e}:${r.day}" title="Changer le statut">⟳</button><button class="btn btn-xs btn-outline" data-cons-rtedit="rp:${e}" title="Modifier">✎</button><button class="btn btn-xs btn-danger" data-cons-del="rp:${e}" title="Supprimer la routine">🗑</button>`;
    if (r.kind === 'wo') return `<button class="btn btn-xs btn-outline" data-edit-wo="${e}" title="Ouvrir">✎</button><button class="btn btn-xs btn-outline" data-cons-dupwo="${e}" title="Dupliquer">⧉</button><button class="btn btn-xs btn-danger" data-cons-del="wo:${e}" title="Supprimer">🗑</button>`;
    return `<button class="btn btn-xs btn-primary" data-toggle-reg="${e}" title="Valider">✓</button><button class="btn btn-xs btn-outline" data-cons-rtedit="reg:${e}" title="Modifier">✎</button><button class="btn btn-xs btn-danger" data-cons-del="reg:${e}" title="Supprimer">🗑</button>`;
  }
  function renderConsolidated() {
    const ws = weekStartStr();
    const all = consRows();
    const rows = consSort(consFilter(all));
    const uniq = k => [...new Set(all.map(r => r[k]).filter(v => v !== '' && v != null))].sort();
    const kpi = { n: rows.length, h: rows.reduce((s, r) => s + r.dur, 0), nt: rows.filter(r => !r.techs.length && !/^(Z|RN|RP)$/.test(r.src)).length, late: rows.filter(r => r.late).length, cf: rows.filter(r => r.conflicts.length).length };
    const ck = (k, label) => `<label class="small"><input type="checkbox" data-consck="${k}" ${consVal(k) ? 'checked' : ''}> ${label}</label>`;
    const bar = wkBar('cons',
      wkSel('cons', 'src', 'Source', CONS_SRC) + wkSel('cons', 'day', 'Jour', S.DAYS.map(d => [d.idx, d.fr])) + wkSel('cons', 'slot', 'Poste', S.SLOTS.map(s => [s.id, s.label])) +
      wkSel('cons', 'area', 'Area', uniq('area')) + wkSel('cons', 'zone', 'Zone', [...new Set(all.flatMap(r => r.zone.split(', ')).filter(Boolean))].sort()) +
      wkSel('cons', 'tech', 'Technicien', techOptions()) + wkSel('cons', 'status', 'Statut', uniq('status')) + wkSel('cons', 'trade', 'Métier', uniq('trade')) +
      wkSel('cons', 'team', 'Équipe', uniq('team')) + wkSel('cons', 'type', 'Type', uniq('type')) + wkSel('cons', 'validator', 'Valideur', respNames()) +
      ck('late', 'En retard') + ck('notech', 'Sans technicien') + ck('conflict', 'En conflit'), rows.length, all.length)
      .replace(/(\d+) \/ (\d+) affiché\(s\)/, '<strong>$1</strong> lignes affichées sur <strong>$2</strong>');
    const th = (k, l) => `<th data-cons-sort="${k}" style="cursor:pointer" title="Trier">${l}${consUI.sortKey === k ? (consUI.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    let body = '', lastG = null;
    rows.forEach(r => {
      if (consUI.group) { const g = consGroupKey(r, consUI.group); if (g !== lastG) { body += `<tr class="grp-row"><td colspan="12"><strong>${esc(g)}</strong></td></tr>`; lastG = g; } }
      body += `<tr class="${r.conflicts.length ? 'conflict' : ''}"><td>${srcBadge(r.badge)}</td><td>${S.DAYS[r.day].short}</td><td>${fmt(r.date)}</td><td>${esc(slotLabelOf(r.slot))}</td><td>${esc(r.area)}</td><td>${esc(r.zone)}</td>
        <td class="small cons-tags">${r.assets.length > 12 ? `<details><summary>${r.assets.length} TAG</summary>${equipHtml(r.assets)}</details>` : equipHtml(r.assets)}</td>
        <td>${esc(r.title)}${r.conflicts.map(confLine).join('')}</td>
        <td>${r.techs.length ? esc(r.techs.join(', ')) : (r.src === 'Z' ? '' : '<span class="muted">—</span>')}</td><td>${r.dur ? r.dur + ' h' : ''}</td><td>${statusBadge(r.status)}${r.late ? ' ' + pill('retard', 'red') : ''}</td><td class="cons-noprint"><div class="actions">${consActions(r)}</div></td></tr>`;
    });
    const timeline = () => {
      const names = [...new Set(rows.flatMap(r => r.techs))].sort();
      const cell = (n, d) => { const l = rows.filter(r => r.day === d && r.techs.includes(n)); const h = l.reduce((s, r) => s + r.dur, 0); return `<td>${l.map(r => `<div class="tl-item ${r.conflicts.length ? 'conflict' : ''}" title="${esc(r.title)}">${srcBadge(r.badge)} ${esc(r.title.slice(0, 26))}</div>`).join('')}${h ? `<div class="small muted">${h} h</div>` : ''}</td>`; };
      const un = rows.filter(r => !r.techs.length && r.src !== 'Z');
      return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Technicien</th>${S.DAYS.map(d => `<th>${d.short} ${fmt(addDays(ws, d.idx)).slice(0, 5)}</th>`).join('')}</tr></thead><tbody>
        ${names.map(n => `<tr><td><strong>${esc(n)}</strong></td>${S.DAYS.map(d => cell(n, d.idx)).join('')}</tr>`).join('')}
        <tr><td><em>Sans technicien</em></td>${S.DAYS.map(d => `<td>${un.filter(r => r.day === d.idx).map(r => `<div class="tl-item">${srcBadge(r.badge)} ${esc(r.title.slice(0, 26))}</div>`).join('')}</td>`).join('')}</tr></tbody></table></div>`;
    };
    return `<div class="cons-printable">
      <div class="kpi-row">
        <div class="kpi"><span>Activités</span><strong>${kpi.n}</strong></div><div class="kpi"><span>Heures planifiées</span><strong>${Math.round(kpi.h * 10) / 10} h</strong></div>
        <div class="kpi"><span>Sans technicien</span><strong>${kpi.nt}</strong></div><div class="kpi"><span>En retard</span><strong>${kpi.late}</strong></div><div class="kpi"><span>Conflits</span><strong>${kpi.cf}</strong></div></div>
      <div class="cons-noprint">${bar}
      <div class="card" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <select class="field field-sm" data-cons-add><option value="">＋ Ajouter…</option><option value="block">Bloc weekly</option><option value="pm">Tâche PM</option><option value="wo">Ordre de travail</option><option value="corr">Tâche corrective</option><option value="rn">Routine Normal</option><option value="rp">Routine Poste</option><option value="reg">Point du registre</option></select>
        <select class="field field-sm" data-cons-group><option value="">Grouper : aucun</option>${[['day', 'Jour'], ['slot', 'Poste'], ['area', 'Area'], ['tech', 'Technicien'], ['src', 'Source']].map(([v, l]) => `<option value="${v}" ${consUI.group === v ? 'selected' : ''}>Grouper : ${l}</option>`).join('')}</select>
        <button class="btn btn-sm btn-outline" data-cons-view="${consUI.view === 'table' ? 'timeline' : 'table'}">${consUI.view === 'table' ? '📅 Timeline' : '☰ Tableau'}</button>
        <button class="btn btn-sm btn-outline" data-act="cons-csv">⬇ CSV (filtré)</button>
        <button class="btn btn-sm btn-outline" data-act="print-cons">🖨 Imprimer (filtré)</button>
        <button class="btn btn-sm btn-outline" data-act="conf-settings">${db.settings.hideConflicts ? '🔕' : '🔔'} Alertes</button>
        <button class="btn btn-sm btn-amber" data-act="generate-week">⚡ Générer les OT manquants</button></div></div>
      <div class="print-only" style="display:none"><h2>Vue consolidée — semaine du ${fmt(ws)} — TSP3</h2></div>
      ${consUI.view === 'timeline' ? timeline() : `<div class="table-wrap"><table class="data-table cons-table"><thead><tr>${th('src', 'Source')}${th('day', 'Jour')}<th>Date</th>${th('slot', 'Poste')}${th('area', 'Area')}<th>Zone</th><th>TAG équipements</th>${th('title', 'Tâche')}${th('tech', 'Technicien(s)')}${th('dur', 'Durée')}${th('status', 'Statut')}<th class="cons-noprint">Actions</th></tr></thead><tbody>${body || '<tr><td colspan="12" class="muted">Aucune ligne.</td></tr>'}</tbody></table></div>`}
    </div>`;
  }

  /** Branche les actions de la vue consolidée */
  function bindConsolidated() {
    $$('[data-consck]').forEach(el => el.onchange = () => { wkF.cons = wkF.cons || {}; wkF.cons[el.dataset.consck] = el.checked ? '1' : ''; persistFilters(); render(); });
    $$('[data-cons-sort]').forEach(el => el.onclick = () => { const k = el.dataset.consSort; consUI.dir = consUI.sortKey === k ? -consUI.dir : 1; consUI.sortKey = k; persistFilters(); render(); });
    $$('[data-cons-group]').forEach(el => el.onchange = () => { consUI.group = el.value; persistFilters(); render(); });
    $$('[data-cons-view]').forEach(el => el.onclick = () => { consUI.view = el.dataset.consView; persistFilters(); render(); });
    $$('[data-cons-add]').forEach(el => el.onchange = () => {
      const v = el.value; el.value = '';
      if (v === 'block') openBlockForm({}); else if (v === 'pm') openPMForm({}); else if (v === 'wo') openWOForm({ planned: weekStartStr() });
      else if (v === 'corr') openBlockForm({ type: 'Correctif', day: 0, slot: 'NORMAL' });
      else if (v) openRoutineForm(v, null);
    });
    $$('[data-cons-pm2wo]').forEach(b => b.onclick = () => {
      const p = db.pmTasks.find(x => x.id === b.dataset.consPm2wo); if (!p) return;
      const nd = computeNextDue(p);
      const id = uid('OT');
      db.workorders.unshift({ id, origin: 'PM ' + p.id, pmId: p.id, equipment: p.assetTag, title: p.title, type: 'Préventif / Preventive', trade: p.trade, team: p.team || db.teams[0], planned: nd.date || todayStr(), shift: 'Normal', duration: p.duration || 1, priority: 'Moyenne / Medium', status: 'À planifier / To schedule', loto: !!p.loto, partsUsed: [], laborRate: 160, extraCost: 0, steps: '', safety: '', tech: (p.techs || []).join(', ') });
      audit('OT créé depuis PM', id); save(); render(); toast('OT créé : ' + id);
    });
    $$('[data-cons-dupwo]').forEach(b => b.onclick = () => {
      const w = db.workorders.find(x => x.id === b.dataset.consDupwo); if (!w) return;
      const c = structuredClone(w); c.id = uid('OT'); c.status = WO_STATUSES[1]; delete c.blockId; c.title = w.title + ' (copie)';
      db.workorders.unshift(c); audit('OT dupliqué', c.id); save(); render();
    });
    $$('[data-cons-cycle]').forEach(b => b.onclick = () => {
      const [k, id, d] = b.dataset.consCycle.split(':');
      const row = (k === 'rn' ? db.dailyNormal : db.shiftRoutine).find(r => r.id === id); if (!row) return;
      if (!Array.isArray(row.days)) row.days = Array(7).fill('Open');
      row.days[+d] = NR_STATES[(NR_STATES.indexOf(row.days[+d]) + 1) % NR_STATES.length];
      audit('Routine statut', `${id} ${S.DAYS[+d].short} → ${row.days[+d]}`); save(); render();
    });
    $$('[data-cons-rtedit]').forEach(b => b.onclick = () => { const [k, id] = b.dataset.consRtedit.split(':'); openRoutineForm(k, id); });
    $$('[data-cons-del]').forEach(b => b.onclick = () => {
      const [k, id] = b.dataset.consDel.split(':');
      const cfg = { block: [db.weeklyMatrix, 'bloc weekly'], pm: [db.pmTasks, 'tâche PM'], wo: [db.workorders, 'OT'], rn: [db.dailyNormal, 'routine Normal (toutes les journées)'], rp: [db.shiftRoutine, 'routine Poste (toutes les journées)'], reg: [db.areaRegister, 'point du registre'] }[k];
      if (!cfg || !confirm(`Supprimer ce ${cfg[1]} ?`)) return;
      if (k === 'block') { if (!guardLock()) return; pushUndo('Suppression bloc'); }
      const i = cfg[0].findIndex(x => x.id === id); if (i < 0) return;
      cfg[0].splice(i, 1); audit('Suppression (vue consolidée)', `${k} ${id}`); save(); render();
    });
    $$('[data-act="cons-csv"]').forEach(b => b.onclick = () => {
      const rows = consSort(consFilter(consRows()));
      const head = ['Source', 'Jour', 'Date', 'Poste', 'Area', 'Zone', 'TAG équipements', 'Tâche', 'Technicien(s)', 'Durée (h)', 'Statut', 'Conflits'];
      const csv = [head, ...rows.map(r => [r.badge, S.DAYS[r.day].fr, r.date, slotLabelOf(r.slot), r.area, r.zone, equipString(r.assets), r.title, r.techs.join(' / '), r.dur, r.status, r.conflicts.join(' | ')])].map(l => l.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(';')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })); a.download = `vue-consolidee-${weekStartStr()}.csv`; a.click();
      audit('Export CSV vue consolidée', rows.length + ' lignes');
    });
  }
  /** Formulaire d'ajout / modification d'une routine (Normal / Poste) ou d'un point du registre */
  function openRoutineForm(kind, id) {
    const arr = kind === 'rn' ? db.dailyNormal : kind === 'rp' ? db.shiftRoutine : db.areaRegister;
    const ex = id ? arr.find(x => x.id === id) : null;
    const isReg = kind === 'reg', isRp = kind === 'rp';
    modal((ex ? 'Modifier' : 'Ajouter') + (isReg ? ' un point du registre' : isRp ? ' une routine de poste' : ' une routine Normal'), `<div class="form-grid">
      ${isReg ? `<div class="form-field"><label>Area</label><input id="rfArea" value="${esc(ex?.area || '')}"></div><div class="form-field"><label>Sous-zone</label><input id="rfSub" value="${esc(ex?.subarea || '')}"></div>
        <div class="form-field full"><label>Périmètre</label><input id="rfTask" value="${esc(ex?.scope || '')}"></div>
        <div class="form-field"><label>Jour</label><select id="rfDay">${S.DAYS.map(d => `<option ${ex?.day === d.fr ? 'selected' : ''}>${d.fr}</option>`).join('')}</select></div>
        <div class="form-field"><label>Statut</label><select id="rfStat">${['À confirmer', 'Validé'].map(s => `<option ${ex?.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>`
      : `<div class="form-field full"><label>Tâche</label><input id="rfTask" value="${esc(ex?.task || '')}"></div>
        <div class="form-field full"><label>Contrôles</label><input id="rfChecks" value="${esc(ex?.checks || '')}"></div>
        ${isRp ? `<div class="form-field"><label>Poste</label><select id="rfShift">${['Poste 1', 'Poste 2', 'Poste 3'].map(s => `<option ${ex?.shift === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>` : ''}
        <div class="form-field"><label>Responsable / technicien</label><select id="rfOwner"><option value="">—</option>${techOptions().map(n => `<option ${ex?.owner === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`}
      <div class="form-field full"><label>Remarque</label><input id="rfNote" value="${esc(ex?.note || '')}"></div></div>`, () => {
      const o = ex || { id: uid(kind === 'reg' ? 'REG' : kind === 'rp' ? 'RP' : 'NR') };
      if (isReg) { Object.assign(o, { area: $('#rfArea').value, subarea: $('#rfSub').value, scope: $('#rfTask').value, day: $('#rfDay').value, status: $('#rfStat').value }); }
      else { Object.assign(o, { task: $('#rfTask').value, checks: $('#rfChecks').value, owner: $('#rfOwner').value }); if (isRp) { o.shift = $('#rfShift').value; o.area = o.area || 'SITE'; o.seq = o.seq || '99'; o.days = o.days || Array(7).fill('Open'); } else o.days = o.days || Array(6).fill('Open'); }
      o.note = $('#rfNote').value;
      if (!ex) arr.push(o);
      audit(ex ? 'Routine modifiée' : 'Routine ajoutée', o.id); save(); render(); return true;
    });
  }

  function renderTasks() {
    const q = ($('#pmSearch')?.value || '').toLowerCase();
    const pFilter = $('#pmPeriod')?.value || '';
    const dueList = db.pmTasks.map(p => ({ p, due: computeNextDue(p) }));
    const filtered = dueList.filter(({ p }) =>
      (!q || JSON.stringify(p).toLowerCase().includes(q)) &&
      (!pFilter || p.periodicityType === pFilter)
    );
    const overdueCount = dueList.filter(x => x.p.active && x.due.overdue).length;
    const soonCount = dueList.filter(x => x.p.active && x.due.dueSoon).length;

    return head(
      'Tâches & Plans Préventifs / Périodicité',
      'Gestion des gammes par périodicité calendaire (Quotidienne, Hebdo, Mensuelle, Annuelle), par compteur (heures) ou conditionnelle.',
      `<button class="btn btn-primary" data-act="new-pm">＋ Nouvelle tâche périodique</button>
       <button class="btn btn-amber" data-act="generate-due-pm">⚡ Créer OT pour tâches à échéance</button>`
    ) +
    `<div class="stats">
      <div class="stat-card"><div class="stat-label">Plans préventifs actifs</div><div class="stat-value">${db.pmTasks.filter(p => p.active).length}</div><div class="stat-meta">sur ${db.pmTasks.length} modèles</div></div>
      <div class="stat-card"><div class="stat-label">En retard / Overdue</div><div class="stat-value" style="color:var(--red)">${overdueCount}</div><div class="stat-meta">À planifier prioritairement</div></div>
      <div class="stat-card"><div class="stat-label">À échéance (7 jours)</div><div class="stat-value" style="color:var(--amber)">${soonCount}</div><div class="stat-meta">Inclus dans génération weekly</div></div>
    </div>
    <div class="card">
      <div class="filters">
        <input class="search" id="pmSearch" placeholder="Rechercher tâche, TAG, zone, scope…" value="${esc(q)}">
        <select class="field" id="pmPeriod">
          <option value="">Toutes périodicités</option>
          ${['Quotidienne', 'Hebdomadaire', 'Mensuelle', 'Trimestrielle', 'Annuelle', 'Compteur (heures)', 'Conditionnelle'].map(x => `<option ${pFilter === x ? 'selected' : ''}>${x}</option>`).join('')}
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>ID</th><th>Tâche / Équipement</th><th>Area / Zone</th><th>Périodicité</th><th>Dernière exéc.</th><th>Prochaine échéance</th><th>Durée / Métier</th><th>Actions</th></tr></thead>
          <tbody>
            ${filtered.map(({ p, due }) => `<tr>
              <td><strong>${esc(p.id)}</strong><br>${p.active ? pill('Actif', 'green') : pill('Inactif', 'gray')}</td>
              <td><strong>${esc(p.title)}</strong><br><span class="small muted">TAG: ${esc(p.assetTag || 'Zone')} · ${(p.scopes || []).join(', ')}</span></td>
              <td>${pill(p.area, 'teal')}<br><span class="small">${esc(p.zone)}</span></td>
              <td>${pill(p.periodicityType, 'blue')}<br><span class="small muted">${p.periodicityType === 'Hebdomadaire' && p.weekday !== '' ? S.DAYS[p.weekday]?.fr : (p.hourInterval ? p.hourInterval + ' h' : p.intervalDays + ' j')}</span></td>
              <td class="small">${fmt(p.lastDone)}</td>
              <td>${due.overdue ? pill('En retard · ' + due.label, 'red') : due.dueSoon ? pill('Bientôt · ' + due.label, 'orange') : pill(due.label, 'green')}</td>
              <td class="small">${p.duration} h<br><span class="muted">${esc(p.trade)}</span></td>
              <td>
                <div class="actions">
                  <button class="btn btn-xs btn-primary" data-exec-pm="${esc(p.id)}" title="Valider exécution aujourd’hui">✓ Fait</button>
                  <button class="btn btn-xs btn-outline" data-wo-from-pm="${esc(p.id)}" title="Créer OT">＋ OT</button>
                  <button class="btn btn-xs btn-outline" data-edit-pm="${esc(p.id)}">✎</button>
                </div>
              </td>
            </tr>`).join('') || '<tr><td colspan="8" class="empty">Aucune tâche</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
  }

  function renderChecklists() {
    const tab = subTabs.checklists || 'round';
    const tabsHtml = `<div class="tabs">
      <button class="tab-btn ${tab === 'round' ? 'active' : ''}" data-subtab="checklists:round">Ronde du jour (Par zone & jour)</button>
      <button class="tab-btn ${tab === 'models' ? 'active' : ''}" data-subtab="checklists:models">Modèles FR/EN (${db.checklistModels.length})</button>
      <button class="tab-btn ${tab === 'done' ? 'active' : ''}" data-subtab="checklists:done">Checklists saisies (${db.checklistsDone.length})</button>
    </div>`;

    let body = '';
    if (tab === 'round') {
      const blocks = weekBlocks().filter(b => b.active && b.day === selectedRoundDay);
      const dayAssets = [];
      const seen = new Set();
      blocks.forEach(b => {
        matchBlockAssets(b).forEach(a => {
          if (!seen.has(a.tag)) { seen.add(a.tag); dayAssets.push({ a, blk: b }); }
        });
      });
      const todayDoneTags = new Set(db.checklistsDone.filter(c => c.date === todayStr()).map(c => c.equipment));
      body = `<div class="card planning-toolbar">
        <div class="form-field"><label>Jour de ronde</label>
          <select class="field" id="roundDaySelect">
            ${S.DAYS.map(d => `<option value="${d.idx}" ${d.idx === selectedRoundDay ? 'selected' : ''}>${d.fr} / ${d.en}</option>`).join('')}
          </select>
        </div>
        <div class="week-kpi"><strong>${blocks.length}</strong><span>zones au programme</span></div>
        <div class="week-kpi"><strong>${dayAssets.length}</strong><span>équipements à inspecter</span></div>
        <div class="week-kpi"><strong>${dayAssets.filter(x => todayDoneTags.has(x.a.tag)).length}</strong><span>contrôlés aujourd’hui</span></div>
      </div>
      <div class="card">
        <div class="section-head"><h2>Périmètre de ronde — ${S.DAYS[selectedRoundDay].fr}</h2></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>TAG</th><th>Équipement</th><th>Bloc / Zone</th><th>Type</th><th>Statut aujourd’hui</th><th>Actions terrain</th></tr></thead>
            <tbody>
              ${dayAssets.slice(0, 120).map(({ a, blk }) => {
                const done = todayDoneTags.has(a.tag);
                return `<tr>
                  <td><strong>${esc(a.tag)}</strong></td>
                  <td>${esc(a.name)}</td>
                  <td><span class="small">${esc(blk.title)}</span></td>
                  <td>${pill(a.type, 'teal')}</td>
                  <td>${done ? pill('Contrôlé', 'green') : pill('À faire', 'orange')}</td>
                  <td>
                    <div class="actions">
                      <button class="btn btn-xs btn-primary" data-run-checklist="${esc(a.tag)}">☑ Checklist</button>
                      <button class="btn btn-xs btn-amber" data-di-asset="${esc(a.tag)}">＋ DI</button>
                      <button class="btn btn-xs btn-outline" data-inspect-asset="${esc(a.id)}">Fiche</button>
                    </div>
                  </td>
                </tr>`;
              }).join('') || '<tr><td colspan="6" class="empty">Aucun équipement sur ce jour</td></tr>'}
            </tbody>
          </table>
          ${dayAssets.length > 120 ? `<p class="small muted">Affichage des 120 premiers équipements sur ${dayAssets.length}.</p>` : ''}
        </div>
      </div>`;
    } else if (tab === 'models') {
      body = `<div class="grid-2">
        ${db.checklistModels.map(m => `<div class="card">
          <div class="section-head"><h2>${esc(m.name)}</h2>${pill(m.version, 'blue')}</div>
          <p class="small muted">${m.items.length} points de contrôle bilingues FR/EN (En marche / À l’arrêt)</p>
          <div class="mini-list">
            ${m.items.map(it => `<div class="mini-row"><strong>${it.num}</strong><span>${esc(it.fr)} <br><em class="muted">${esc(it.en)}</em></span></div>`).join('')}
          </div>
          <div class="actions" style="margin-top:12px">
            <button class="btn btn-sm btn-primary" data-run-model="${esc(m.id)}">Démarrer saisie</button>
          </div>
        </div>`).join('')}
      </div>`;
    } else {
      body = `<div class="card">
        <h2>Historique des checklists saisies</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Date</th><th>Modèle</th><th>Équipement</th><th>Mode</th><th>Résultat</th><th>Signé par</th></tr></thead>
            <tbody>
              ${db.checklistsDone.map(c => `<tr>
                <td>${fmt(c.date)}</td>
                <td>${esc(c.modelName)}</td>
                <td><strong>${esc(c.equipment)}</strong></td>
                <td>${pill(c.mode === 'stop' ? 'À l’arrêt (LOTO)' : 'En marche', c.mode === 'stop' ? 'red' : 'green')}</td>
                <td>${c.hasAnomaly ? pill('Anomalie détectée', 'red') : pill('Conforme', 'green')}</td>
                <td>${esc(c.signedBy)}</td>
              </tr>`).join('') || '<tr><td colspan="6" class="empty">Aucune checklist saisie pour le moment</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
    }

    return head(
      'Rondes du jour & Checklists FR/EN',
      'Checklists bilingues industrielles (Fait / Non fait / N/A, mesures avec seuils, sécurité LOTO bloquante, conversion anomalie → DI).',
      `<button class="btn btn-primary" data-act="start-any-checklist">☑ Saisir une checklist</button>`
    ) + tabsHtml + body;
  }

  function filteredWOs() {
    const q = ($('#woSearch')?.value || '').toLowerCase(), s = $('#woStatus')?.value || '';
    return db.workorders.filter(o => (!q || JSON.stringify(o).toLowerCase().includes(q)) && (!s || o.status === s));
  }
  function renderWorkOrders() {
    const tab = subTabs.workorders || 'wo';
    const tabsHtml = `<div class="tabs">
      <button class="tab-btn ${tab === 'wo' ? 'active' : ''}" data-subtab="workorders:wo">Ordres de travail (${db.workorders.length})</button>
      <button class="tab-btn ${tab === 'di' ? 'active' : ''}" data-subtab="workorders:di">Demandes d’intervention DI (${db.requests.length})</button>
    </div>`;

    let body = '';
    if (tab === 'di') {
      body = `<div class="card">
        <div class="section-head">
          <h2>File des Demandes d’Intervention (DI)</h2>
          <button class="btn btn-sm btn-amber" data-act="new-di">＋ Créer DI rapide (<1 min)</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>DI N°</th><th>Date</th><th>Équipement</th><th>Urgence</th><th>Description / Symptôme</th><th>Statut</th><th>Actions</th></tr></thead>
            <tbody>
              ${db.requests.map(r => `<tr>
                <td><strong>${esc(r.id)}</strong><br><span class="small muted">${esc(r.reporter)}</span></td>
                <td class="small">${fmt(r.createdAt)}</td>
                <td><strong>${esc(r.equipment)}</strong><br><span class="small muted">${esc(r.area)} · ${esc(r.zone)}</span></td>
                <td>${statusBadge(r.urgency)}</td>
                <td class="small">${esc(r.description)}${r.photo ? '<br><span class="muted">📷 Photo jointe</span>' : ''}${r.rejectReason ? `<br><span style="color:var(--red)">Rejet : ${esc(r.rejectReason)}</span>` : ''}</td>
                <td>${statusBadge(r.status)}</td>
                <td>
                  <div class="actions">
                    ${r.status === 'Nouvelle' ? `<button class="btn btn-xs btn-primary" data-di-to-wo="${esc(r.id)}">✓ Valider → OT</button>
                    <button class="btn btn-xs btn-danger" data-reject-di="${esc(r.id)}">✕ Rejeter</button>` : ''}
                    <button class="btn btn-xs btn-outline" data-edit-di="${esc(r.id)}">✎ Modifier</button><button class="btn btn-xs btn-danger" data-del-di="${esc(r.id)}">🗑</button>
                    ${r.woId ? `<button class="btn btn-xs btn-outline" data-edit-wo="${esc(r.woId)}">Voir ${esc(r.woId)}</button>` : ''}
                  </div>
                </td>
              </tr>`).join('') || '<tr><td colspan="7" class="empty">Aucune demande d’intervention. Créez une DI depuis le bouton ＋ DI ou une checklist.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
    } else {
      const q = ($('#woSearch')?.value || '').toLowerCase();
      const s = $('#woStatus')?.value || '';
      const filtered = filteredWOs();
      const mode = subTabs.woMode || 'list';
      body = `<div class="card">
        <div class="filters">
          <input class="search" id="woSearch" placeholder="OT, TAG, équipe, tâche…" value="${esc(q)}">
          <select class="field" id="woStatus">
            <option value="">Tous statuts</option>
            ${WO_STATUSES.map(x => `<option ${s === x ? 'selected' : ''}>${x}</option>`).join('')}
          </select>
          <button class="btn btn-sm btn-danger" data-act="del-wo-sel">🗑 Supprimer la sélection (${woSel.size})</button>
          <button class="btn btn-sm btn-danger" data-act="del-wo-filtered">🗑 Supprimer le résultat filtré (${filtered.length})</button>
          <button class="btn btn-sm ${mode === 'list' ? 'btn-primary' : 'btn-outline'}" data-womode="list">Liste</button>
          <button class="btn btn-sm ${mode === 'kanban' ? 'btn-primary' : 'btn-outline'}" data-womode="kanban">Kanban</button>
        </div>
        ${mode === 'list' ? `<div class="table-wrap">
          <table class="data-table">
            <thead><tr><th><input type="checkbox" id="woSelAll"></th><th>OT</th><th>Date / Shift</th><th>Équipement & Tâche</th><th>Équipe / Durée</th><th>Sécurité LOTO</th><th>Coût est.</th><th>Statut</th><th></th></tr></thead>
            <tbody>
              ${filtered.map(o => `<tr>
                <td><input type="checkbox" data-wo-sel="${esc(o.id)}" ${woSel.has(o.id) ? 'checked' : ''}></td>
                <td><strong>${esc(o.id)}</strong><br>${pill(o.type, 'blue')}</td>
                <td class="small">${fmt(o.planned)}<br>${esc(o.shift)}</td>
                <td><strong>${esc(o.equipment)}</strong><br><span class="small">${esc(o.title)}</span></td>
                <td class="small">${esc(o.team)}<br>${o.duration} h · ${esc(o.trade)}</td>
                <td>${o.loto ? (o.lotoValidated ? pill('LOTO Validé', 'green') : pill('LOTO Requis', 'red')) : pill('Sans LOTO', 'gray')}</td>
                <td class="small"><strong>${woCost(o).toLocaleString('fr-FR')} DH</strong></td>
                <td>${statusBadge(o.status)}</td>
                <td><div class="actions"><button class="btn btn-xs btn-outline" data-edit-wo="${esc(o.id)}">✎ Modifier</button><button class="btn btn-xs btn-danger" data-del-wo="${esc(o.id)}">🗑</button></div></td>
              </tr>`).join('') || '<tr><td colspan="9" class="empty">Aucun OT. Générez le plan weekly ou créez un OT.</td></tr>'}
            </tbody>
          </table>
        </div>` : `<div class="kanban-grid">
          ${['À planifier / To schedule', 'Planifié / Planned', 'Libéré / Released', 'En cours / In progress', 'Terminé / Completed', 'Clôturé / Closed'].map(st => {
            const col = filtered.filter(o => o.status === st);
            return `<div class="kanban-col">
              <h3><span>${esc(st.split(' / ')[0])}</span><span>${col.length}</span></h3>
              ${col.map(o => `<button class="day-task" style="margin-bottom:8px" data-edit-wo="${esc(o.id)}">
                <div class="task-line"><strong>${esc(o.equipment)}</strong>${pill(o.duration + 'h', 'teal')}</div>
                <div class="small">${esc(o.title)}</div>
                <div class="task-foot">${esc(o.id)} · ${fmt(o.planned)}</div>
              </button>`).join('') || '<div class="small muted">Vide</div>'}
            </div>`;
          }).join('')}
        </div>`}
      </div>`;
    }

    return head(
      'Demandes (DI) & Ordres de travail (OT)',
      'Workflow anomalie → DI → OT planifié → LOTO/Permis → Exécution → Codes défaillance → Clôture & Coût.',
      `<button class="btn btn-amber" data-act="new-di">＋ Nouvelle DI</button>
       <button class="btn btn-primary" data-act="new-wo">＋ Nouvel OT</button>`
    ) + tabsHtml + body;
  }

  function renderAssets() {
    const q = ($('#assetSearch')?.value || '').toLowerCase();
    const cl = $('#classFilter')?.value || '';
    const cr = $('#critFilter')?.value || '';
    syncAreas();
    const areaGroups = areaList().map(a => a.code);
    const treeHtml = areaGroups.map(grp => {
      const inGrp = db.assets.filter(a => a.areaGroup === grp);
      const zones = [...new Set(inGrp.map(a => a.zone || 'Non attribué'))].sort();
      return `<div class="tree-area">
        <button class="tree-area-btn ${assetTreeFilter.area === grp && !assetTreeFilter.zone ? 'active' : ''}" data-tree-area="${grp}">
          <span>${grp}</span><span>${inGrp.length}</span>
        </button>
        <div class="tree-zones">
          ${zones.map(z => {
            const cnt = inGrp.filter(a => (a.zone || 'Non attribué') === z).length;
            const act = assetTreeFilter.area === grp && assetTreeFilter.zone === z;
            return `<button class="tree-zone-btn ${act ? 'active' : ''}" data-tree-zone="${grp}::${esc(z)}"><span>${esc(z)}</span><span>${cnt}</span></button>`;
          }).join('')}
        </div>
      </div>`;
    }).join('');

    const filtered = db.assets.filter(a =>
      (!assetTreeFilter.area || a.areaGroup === assetTreeFilter.area) &&
      (!assetTreeFilter.zone || (a.zone || 'Non attribué') === assetTreeFilter.zone) &&
      (!cl || a.class === cl) &&
      (!cr || a.criticality === cr) &&
      (!q || JSON.stringify(a).toLowerCase().includes(q))
    );

    return head(
      'Référentiel Équipements & Composants',
      `Arbre hiérarchique Site → Area → Sous-zone → Équipement → Composants (${db.assets.length} actifs).`,
      `<button class="btn btn-primary" data-act="new-asset">＋ Ajouter équipement</button>
       <button class="btn btn-outline" data-act="manage-areas">⚙ Areas & Sous-zones</button>
       <button class="btn btn-amber" data-act="bulk-assign" id="bulkBtn">⇄ Affecter la sélection (${assetSel.size})</button>
       <button class="btn btn-outline" data-act="export">Exporter JSON</button>`
    ) +
    `<div class="tree-layout">
      <div class="tree-panel">
        <div class="section-head"><h2>Arbre TSP3</h2>${assetTreeFilter.area ? '<button class="btn btn-xs btn-outline" data-tree-reset="1">Tout voir</button>' : ''}</div>
        ${treeHtml}
      </div>
      <div class="card">
        <div class="filters">
          <input class="search" id="assetSearch" placeholder="TAG, MP2, description, zone, type…" value="${esc(q)}">
          <select class="field" id="classFilter">
            <option value="">Toutes classes</option>
            <option ${cl === 'Equipment' ? 'selected' : ''}>Equipment</option>
            <option ${cl === 'Instrumentation' ? 'selected' : ''}>Instrumentation</option>
          </select>
          <select class="field" id="critFilter">
            <option value="">Criticité A/B/C</option>
            <option ${cr === 'A' ? 'selected' : ''}>A</option>
            <option ${cr === 'B' ? 'selected' : ''}>B</option>
            <option ${cr === 'C' ? 'selected' : ''}>C</option>
          </select>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th><input type="checkbox" id="selAllAssets" title="Tout sélectionner (page affichée)"></th><th>TAG / MP2</th><th>Désignation</th><th>Area / Sous-zone</th><th>Crit. / kW / In</th><th>Composants</th><th>État</th><th>Actions</th></tr></thead>
            <tbody id="assetRows">${assetRowsHtml(filtered.slice(0, 200))}</tbody>
          </table>
          <p class="small muted">Affichage ${Math.min(200, filtered.length)} sur ${filtered.length} résultat(s).</p>
        </div>
      </div>
    </div>`;
  }

  function assetRowsHtml(arr) {
    return arr.map(a => `<tr>
      <td><input type="checkbox" data-sel-asset="${esc(a.id)}" ${assetSel.has(a.id) ? 'checked' : ''}></td>
      <td><strong>${esc(a.tag)}</strong><br><span class="small muted">${esc(a.mp2Code || a.id)}</span></td>
      <td>${esc(a.name)}<br><span class="small muted">${esc(a.type)}</span></td>
      <td>${pill(a.areaGroup, 'teal')}<br><span class="small muted">${esc(a.zone)}</span></td>
      <td>${pill(a.criticality || 'B', a.criticality === 'A' ? 'red' : a.criticality === 'B' ? 'orange' : 'gray')} <span class="small">${a.power ? a.power + ' kW' : ''}${a.nominalCurrent ? ' · <strong>' + a.nominalCurrent + ' A</strong>' : ''}</span></td>
      <td><span class="small">${(a.components || []).length} comp.</span></td>
      <td>${statusBadge(a.state)}</td>
      <td>
        <div class="actions">
          <button class="btn btn-xs btn-primary" data-inspect-asset="${esc(a.id)}">Fiche & QR</button>
          <button class="btn btn-xs btn-outline" data-dup-asset="${esc(a.id)}" title="Dupliquer">⧉</button>
        </div>
      </td>
    </tr>`).join('') || '<tr><td colspan="8" class="empty">Aucun équipement trouvé</td></tr>';
  }

  function renderOperations() {
    const tab = subTabs.operations || 'stock';
    const tabsHtml = `<div class="tabs">
      <button class="tab-btn ${tab === 'stock' ? 'active' : ''}" data-subtab="operations:stock">Magasin & Pièces de rechange (${db.parts.length})</button>
      <button class="tab-btn ${tab === 'safety' ? 'active' : ''}" data-subtab="operations:safety">Sécurité LOTO, Permis & Habilitations</button>
      <button class="tab-btn ${tab === 'calib' ? 'active' : ''}" data-subtab="operations:calib">Étalonnage & Métrologie (${db.calibrations.length})</button>
    </div>`;

    let body = '';
    if (tab === 'stock') {
      body = `<div class="card">
        <div class="section-head">
          <h2>Catalogue Pièces de Rechange & Alertes Stock</h2>
          <button class="btn btn-sm btn-primary" data-act="new-part">＋ Nouvel article</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Code</th><th>Désignation & Réf</th><th>Emplacement</th><th>Stock / Mini-Max</th><th>Prix unitaire</th><th>Compatibilité</th><th>Actions</th></tr></thead>
            <tbody>
              ${db.parts.map(p => `<tr>
                <td><strong>${esc(p.code)}</strong><br>${p.critical ? pill('Critique', 'red') : pill('Standard', 'gray')}</td>
                <td><strong>${esc(p.name)}</strong><br><span class="small muted">Réf: ${esc(p.ref)}</span></td>
                <td class="small">${esc(p.location)}</td>
                <td><strong style="color:${p.qty <= p.min ? 'var(--red)' : 'var(--green)'}">${p.qty} ${esc(p.unit)}</strong><br><span class="small muted">Min ${p.min} / Max ${p.max}</span></td>
                <td class="small">${p.price} DH</td>
                <td class="small muted">${esc(p.compatible)}</td>
                <td>
                  <div class="actions">
                    <button class="btn btn-xs btn-primary" data-stock-move="${esc(p.id)}:in">+ Entrée</button>
                    <button class="btn btn-xs btn-outline" data-stock-move="${esc(p.id)}:out">- Sortie</button>
                  </div>
                </td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
    } else if (tab === 'safety') {
      body = `<div class="grid-2">
        <div class="card">
          <div class="section-head"><h2>Habilitations & Équipes</h2><button class="btn btn-sm btn-outline" data-act="new-staff">＋ Technicien</button></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Intervenant</th><th>Métier / Area</th><th>Habilitations & Expiration</th><th></th></tr></thead>
              <tbody>
                ${db.staff.map(s => `<tr>
                  <td><strong>${esc(s.name)}</strong><br><span class="small muted">${esc(s.role)} · ${s.rate} DH/h</span></td>
                  <td class="small">${esc(s.trade)}<br>${pill(s.area, 'teal')}<br><span class="muted">${esc((s.team || '').split(' / ')[0])}</span></td>
                  <td>${s.certs.map(c => {
                    const exp = c.expiry < addDays(todayStr(), 45);
                    return `<div class="small" style="margin-bottom:3px">${pill(c.name, exp ? 'orange' : 'green')} <span class="muted">exp. ${fmt(c.expiry)}</span></div>`;
                  }).join('')}</td>
                  <td><button class="btn btn-xs btn-outline" data-edit-staff="${esc(s.id)}">✎</button></td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="section-head"><h2>Consignations LOTO & Permis actifs</h2><button class="btn btn-sm btn-danger" data-act="new-loto">＋ Nouveau LOTO</button></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Équipement</th><th>Points / Cadenas</th><th>VAT</th><th>Statut</th><th>Action</th></tr></thead>
              <tbody>
                ${db.lotoLogs.map(l => `<tr>
                  <td><strong>${esc(l.tag)}</strong><br><span class="small muted">${fmt(l.date)} · ${esc(l.by)}</span></td>
                  <td class="small">${esc(l.points)}</td>
                  <td>${l.vat ? pill('VAT OK', 'green') : pill('En attente', 'red')}</td>
                  <td>${statusBadge(l.status)}</td>
                  <td>${l.status === 'Consigné' ? `<button class="btn btn-xs btn-primary" data-deloto="${esc(l.id)}">Déconsigner</button>` : '—'}</td>
                </tr>`).join('') || '<tr><td colspan="5" class="empty">Aucune consignation active enregistrée</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;
    } else {
      body = renderCalibration();
    }

    return head(
      'Magasin, Sécurité HSE & Étalonnage',
      'Gestion des pièces de rechange, consignations LOTO, habilitations intervenants et métrologie des instruments.',
      ''
    ) + tabsHtml + body;
  }

  function renderHistoryKPI() {
    const tab = subTabs.history || 'kpi';
    const tabsHtml = `<div class="tabs">
      <button class="tab-btn ${tab === 'kpi' ? 'active' : ''}" data-subtab="history:kpi">Indicateurs KPI Maintenance</button>
      <button class="tab-btn ${tab === 'reports' ? 'active' : ''}" data-subtab="history:reports">Historique Terrain (${db.history.length} lignes)</button>
      <button class="tab-btn ${tab === 'audit' ? 'active' : ''}" data-subtab="history:audit">Journal d’audit (${db.audit.length})</button>
    </div>`;

    let body = '';
    if (tab === 'kpi') {
      const wos = db.workorders;
      const prev = wos.filter(w => /Préventif|Inspection|Étalonnage/i.test(w.type)).length;
      const corr = wos.filter(w => /Correctif/i.test(w.type)).length;
      const histCorr = db.history.filter(h => /Corrective/i.test(h.workType)).length;
      const histPrev = db.history.filter(h => /Preventive|Inspection|Calibration/i.test(h.workType)).length;
      const totalCost = wos.reduce((s, w) => s + woCost(w), 0);
      const avgMTTR = corr ? (wos.filter(w => /Correctif/i.test(w.type)).reduce((s, w) => s + (Number(w.duration) || 0), 0) / corr).toFixed(1) : '2.4';

      body = `<div class="stats">
        <div class="stat-card"><div class="stat-label">Ratio Préventif / Correctif (OT)</div><div class="stat-value">${wos.length ? Math.round((prev / wos.length) * 100) : 0}%</div><div class="stat-meta">${prev} préventifs · ${corr} correctifs (cible ≥ 70%)</div></div>
        <div class="stat-card"><div class="stat-label">MTTR estimé (Correctif)</div><div class="stat-value">${avgMTTR} h</div><div class="stat-meta">Temps moyen de réparation</div></div>
        <div class="stat-card"><div class="stat-label">Coût cumulé des OT</div><div class="stat-value">${totalCost.toLocaleString('fr-FR')} DH</div><div class="stat-meta">Main-d’œuvre + pièces + sous-traitance</div></div>
        <div class="stat-card"><div class="stat-label">Historique 89 rapports</div><div class="stat-value">${histPrev} / ${histCorr}</div><div class="stat-meta">Préventif vs Correctif sur site</div></div>
      </div>
      <div class="card">
        <h2>Répartition des travaux historiques par type (Daily_Maintenance_Work_Report_TSP3.xlsx)</h2>
        <div class="control-list">
          ${Object.entries(db.history.reduce((acc, h) => { const k = h.workType || 'Autre'; acc[k] = (acc[k] || 0) + 1; return acc; }, {}))
            .sort((a, b) => b[1] - a[1]).slice(0, 10)
            .map(([k, v]) => `<div><span>${esc(k)}</span><strong>${v} interventions</strong></div>`).join('')}
        </div>
      </div>`;
    } else if (tab === 'reports') {
      const q = ($('#histSearch')?.value || '').toLowerCase();
      const t = $('#histType')?.value || '';
      const filtered = db.history.filter(h =>
        (!q || JSON.stringify(h).toLowerCase().includes(q)) &&
        (!t || h.workType === t)
      );
      body = `<div class="card">
        <div class="filters">
          <input class="search" id="histSearch" placeholder="TAG, description, rapport, date…" value="${esc(q)}">
          <select class="field" id="histType">
            <option value="">Tous travaux</option>
            ${[...new Set(db.history.map(h => h.workType).filter(Boolean))].sort().map(x => `<option ${t === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}
          </select>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Date / Rapport</th><th>Équipement</th><th>Type</th><th>Description</th><th>Statut</th><th>Suivi</th></tr></thead>
            <tbody id="histRows">${filtered.slice(0, 200).map(h => `<tr>
              <td class="small">${fmt(h.date)}<br><span class="muted">${esc(h.report)} · ${esc(h.shift)}</span></td>
              <td><strong>${esc(h.equipment)}</strong></td>
              <td>${esc(h.workType)}</td>
              <td class="small">${esc(h.description)}</td>
              <td>${statusBadge(h.status || '—')}</td>
              <td class="small muted">${esc(h.followup || '—')}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </div>`;
    } else {
      body = `<div class="card">
        <h2>Journal d’audit des modifications</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Horodatage</th><th>Utilisateur / Rôle</th><th>Action</th><th>Détail</th></tr></thead>
            <tbody>
              ${db.audit.map(a => `<tr>
                <td class="small">${esc(a.at)}</td>
                <td class="small">${esc(a.user || db.settings.user)} (${esc(a.role || '—')})</td>
                <td><strong>${esc(a.a)}</strong></td>
                <td class="small muted">${esc(a.d)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
    }

    return head(
      'Historique Terrain & Indicateurs KPI',
      'Exploitation des 89 rapports journaliers, suivi MTBF/MTTR, ratio préventif/correctif et audit.',
      `<button class="btn btn-outline" data-act="export-history">Exporter historique JSON</button>`
    ) + tabsHtml + body;
  }

  function renderSettings() {
    return head(
      'Paramètres & Administration',
      'Capacité journalière, équipes, import/export JSON complet et réinitialisation.',
      `<button class="btn btn-primary" data-act="export">📤 Exporter toute la base (JSON)</button>
       <button class="btn btn-outline" data-act="import">📥 Importer une sauvegarde JSON</button>
       <button class="btn btn-outline" data-act="merge-embedded">⤓ Intégrer techniciens & tâches embarqués</button>`
    ) +
    `<div class="settings-grid">
      <div class="card">
        <h2>Sources intégrées</h2>
        <p class="small muted">Equipments_TSP3.xlsx · Daily_Maintenance_Work_Report_TSP3.xlsx · TSP3_Weekly_Maintenance_Plan_Week1.xlsm · Cahier des charges GMAO</p>
        <strong>${db.assets.length} actifs · ${db.weeklyMatrix.length} blocs weekly · ${db.pmTasks.length} tâches périodiques · ${db.history.length} historiques</strong>
      </div>
      <div class="card">
        <h2>Capacité journalière</h2>
        <p class="small muted">Capacité actuelle : <strong>${db.settings.capacity} h/jour</strong>. Valeur historique ; le plan utilise désormais la capacité de chaque poste (Normal 8 h / 4 h le samedi, shifts 8 h × nombre de techniciens).</p>
        <button class="btn btn-sm btn-outline" data-act="capacity">Modifier capacité</button>
      </div>
      <div class="card">
        <h2>Équipes (${db.teams.length})</h2>
        <div class="mini-list">
          ${db.teams.map(tm => `<div class="mini-row"><span><strong>${esc(tm)}</strong><br><span class="small muted">${db.staff.filter(s => s.team === tm).length} technicien(s) · ${db.weeklyMatrix.filter(b => b.team === tm).length} bloc(s) weekly</span></span>
            <span style="margin-left:auto"><button class="btn btn-xs btn-outline" data-team-edit="${esc(tm)}">✎</button> <button class="btn btn-xs btn-danger" data-team-del="${esc(tm)}">✕</button></span></div>`).join('')}
        </div>
        <div style="margin-top:10px"><button class="btn btn-sm btn-outline" data-act="new-team">＋ Ajouter équipe</button></div>
      </div>
      <div class="card" style="grid-column:1/-1">
        <div class="section-head"><h2>Techniciens & intervenants (${db.staff.length})</h2><button class="btn btn-sm btn-primary" data-act="new-staff">＋ Ajouter technicien</button></div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>Nom</th><th>Fonction</th><th>Métier</th><th>Groupe de poste</th><th>Équipe</th><th>Area</th><th>Taux</th><th>Habilitations</th><th></th></tr></thead>
          <tbody>${db.staff.map(s => `<tr>
            <td><strong>${esc(s.name)}</strong>${s.isExecutor === false ? ' ' + pill('Valideur', 'orange') : ''}</td><td class="small">${esc(s.role)}</td><td class="small">${esc(s.trade)}</td>
            <td>${pill((s.shiftGroup || 'Normal') === 'Normal' ? 'Normal' : crewName(s.shiftGroup), (s.shiftGroup || 'Normal') === 'Normal' ? 'gray' : 'purple')}</td><td class="small">${esc(s.team || '—')}</td><td>${pill(s.area, 'teal')}</td><td class="small">${s.rate} DH/h</td>
            <td class="small">${(s.certs || []).length}</td>
            <td><div class="actions"><button class="btn btn-xs btn-outline" data-edit-staff="${esc(s.id)}">✎ Modifier</button><button class="btn btn-xs btn-danger" data-del-staff="${esc(s.id)}">✕</button></div></td>
          </tr>`).join('') || '<tr><td colspan="9" class="empty">Aucun technicien</td></tr>'}</tbody>
        </table></div>
      </div>
      <div class="card">
        <h2>Areas & Sous-zones (${areaList().length} / ${areaList().reduce((n, a) => n + a.subareas.length, 0)})</h2>
        <p class="small muted">${areaList().map(a => `<strong>${esc(a.code)}</strong> · ${esc(a.name)} — ${a.subareas.length} sous-zone(s) · ${countIn(a.code)} équip.`).join('<br>')}</p>
        <button class="btn btn-sm btn-primary" data-act="manage-areas">⚙ Gérer areas, sous-zones & affectations</button>
      </div>
      <div class="card" style="grid-column:1/-1">
        <div class="section-head"><h2>Postes & rotation des équipes de shift</h2><button class="btn btn-sm btn-primary" data-act="rotation">⚙ Modifier la rotation</button></div>
        <p class="small muted">Normal : Lun–Ven 08h–13h &amp; 14h–17h (8 h) · Sam 08h–12h (4 h) · Dim repos. Shifts 3×8 : 06h–14h · 14h–22h · 22h–06h, 4 équipes (A–D) pour 3 postes + 1 repos. Cycle : <strong>${esc(db.shiftRotation.pattern.join(' · '))}</strong> · départ ${fmt(db.shiftRotation.anchor)} · décalages ${S.SHIFT_TEAMS.map(x => x + '=' + (db.shiftRotation.offsets[x] || 0)).join(' ')}</p>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Jour</th><th>Poste 1 (06–14)</th><th>Poste 2 (14–22)</th><th>Poste 3 (22–06)</th><th>Repos</th></tr></thead><tbody>
          ${S.DAYS.map(d => { const ds = addDays(weekStartStr(), d.idx); const cell = p => { const tm = rotationTeams(p, ds); return tm.map(x => `<strong>${esc(crewName(x))}</strong><br><span class="small muted">${esc(db.staff.filter(s => s.shiftGroup === x).map(s => s.name).join(', ') || 'aucun technicien affecté')}</span>`).join('<br>') || '—'; }; return `<tr><td><strong>${d.fr}</strong> <span class="small muted">${fmt(ds)}</span></td><td>${cell('S1')}</td><td>${cell('S2')}</td><td>${cell('S3')}</td><td>${cell('R')}</td></tr>`; }).join('')}
        </tbody></table></div>
        <p class="small muted">Affectez chaque technicien à un groupe (Normal / Équipe A–D) dans « Techniciens & intervenants ».</p>
      </div>
      <div class="card">
        <div class="section-head"><h2>Responsables & valideurs (${(db.settings.responsibles || []).length})</h2><button class="btn btn-sm btn-primary" data-act="resp-new">＋ Ajouter</button></div>
        <p class="small muted">Signataires et valideurs (plan, LOTO / permis, clôture d’OT). Ils ne sont <strong>pas</strong> proposés comme exécutants.</p>
        <div class="mini-list">${(db.settings.responsibles || []).map((r, i) => `<div class="mini-row"><span><strong>${esc(r.name)}</strong><br><span class="small muted">${esc(r.role)}</span></span><span style="margin-left:auto"><button class="btn btn-xs btn-outline" data-resp-edit="${i}">✎</button> <button class="btn btn-xs btn-danger" data-resp-del="${i}">✕</button></span></div>`).join('') || '<div class="small muted">Aucun responsable</div>'}</div>
      </div>
      <div class="card">
        <h2>Document imprimable</h2>
        <p class="small muted">${esc(db.settings.factory || 'TSP3')} — ${(db.settings.responsibles || []).map(r => esc(r.name)).join(' · ')}</p>
        <button class="btn btn-sm btn-outline" data-act="print-settings">✎ Usine, logo & responsables</button>
      </div>
      <div class="card">
        <h2>Nettoyage du référentiel</h2>
        <p class="small muted">Supprime les brosses CA (G_CA_BC*) non installées, force les désignations FR / EN et recalcule les courants nominaux manquants.</p>
        <button class="btn btn-sm btn-outline" data-act="clean-assets">Nettoyer maintenant</button>
      </div>
      <div class="card">
        <h2>Réinitialisation</h2>
        <p class="small muted">Recharge les données intégrées et la matrice weekly par défaut (efface les saisies locales).</p>
        <button class="btn btn-sm btn-danger" data-act="reset">Réinitialiser GMAO</button>
      </div>
    </div>`;
  }

  // ==================== MODALS & WORKFLOWS ====================

  function modal(title, body, saveFn, saveText = 'Enregistrer', large = false) {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal-backdrop">
      <div class="modal ${large ? 'modal-lg' : ''}">
        <div class="modal-head"><h2>${title}</h2><button class="modal-close" id="mclose">×</button></div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">
          ${saveFn ? `<button class="btn btn-outline" id="mcancel">Annuler</button><button class="btn btn-primary" id="msave">${saveText}</button>` : `<button class="btn btn-primary" id="mcancel">Fermer</button>`}
        </div>
      </div>
    </div>`;
    $('#mclose').onclick = closeModal;
    $('#mcancel').onclick = closeModal;
    if ($('#msave')) $('#msave').onclick = () => { if (saveFn() !== false) closeModal(); };
  }

  function closeModal() { $('#modalRoot').innerHTML = ''; }

  function openBlockForm(blk = {}) {
    const isNew = !blk.id;
    modal(isNew ? 'Ajouter un bloc au Plan Weekly' : 'Modifier le bloc Weekly', `
      <div class="form-grid">
        <div class="form-field full"><label>Titre / Zone & Équipements</label><input id="bTitle" value="${esc(blk.title || '')}" placeholder="Ex: Primary (moteurs, instruments, caméras, sectionneurs, AU…)"></div>
        <div class="form-field"><label>Jour de la semaine</label>
          <select id="bDay">${S.DAYS.map(d => `<option value="${d.idx}" ${(blk.day ?? 0) === d.idx ? 'selected' : ''}>${d.fr} / ${d.en}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Type de bloc</label>
          <select id="bKind"><option value="zone" ${blk.kind !== 'recurring' ? 'selected' : ''}>Rotation de zone</option><option value="recurring" ${blk.kind === 'recurring' ? 'selected' : ''}>Tâche récurrente (Compresseur / Salle élec / HVAC)</option></select>
        </div>
        <div class="form-field"><label>Area</label>
          <select id="bArea">${areaList().map(a => `<option value="${esc(a.code)}" ${blk.area === a.code ? 'selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Périodicité</label><input id="bPer" value="${esc(blk.periodicity || 'Hebdomadaire')}"></div>
        <div class="form-field"><label>Durée estimée (heures)</label><input id="bHrs" type="number" step="0.25" min="0.25" value="${blk.hours || 2}"></div>
        <div class="form-field"><label>Équipe</label><select id="bTeam">${db.teams.map(t => `<option ${blk.team === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
        <div class="form-field"><label>Poste / Shift</label><select id="bSlot">${S.SLOTS.map(sl => `<option value="${sl.id}" ${(blk.slot || 'NORMAL') === sl.id ? 'selected' : ''}>${sl.label} (${sl.id === 'NORMAL' ? '08h–17h' : sl.time})</option>`).join('')}</select></div>
        <div class="form-field"><label>Nature de la tâche</label><select id="bType">${S.PLAN_TYPES.map(x => `<option ${(blk.type || 'Préventif') === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="form-field full"><label>Techniciens affectés à cette tâche${blk.weekOf ? '' : ` (semaine du ${fmt(weekStartStr())})`} — ● = de service ce jour sur ce poste</label>${techPickerHtml('bTechs', blockTechs(blk), addDays(weekStartStr(), blk.day ?? 0), blk.slot || 'NORMAL')}</div>
        <div class="form-field full"><label>Équipements ajoutés manuellement (TAG|TAG|… sans espace — s’ajoutent au filtre TAG / sous-zones)</label><textarea id="bEquip" rows="2" placeholder="G_BC_13|G_BC_38">${esc((blk.equipTags || []).join('|'))}</textarea></div>
        <div class="form-field"><label>Portée</label><select id="bWeekOnly"><option value="" ${!blk.weekOf ? 'selected' : ''}>Tâche fixe (toutes les semaines)</option><option value="1" ${blk.weekOf ? 'selected' : ''}>Ponctuelle : semaine du ${fmt(blk.weekOf || weekStartStr())} seulement</option></select></div>
        <div class="form-field"><label>Responsable validation</label>${validatorSelect('bValidator', blk.validator)}</div>
        <div class="form-field"><label>Métier</label><input id="bTrade" value="${esc(blk.trade || 'Électricité & Instrumentation')}"></div>
        <div class="form-field"><label>LOTO requis</label><select id="bLoto"><option value="true" ${blk.loto ? 'selected' : ''}>Oui</option><option value="false" ${!blk.loto ? 'selected' : ''}>Non</option></select></div>
        <div class="form-field full"><label>Sous-zones couvertes — cochez / décochez <span id="bZonesCount" class="muted"></span></label>${zonePickerHtml('bZones', blk.area, blk.zones || [], false)}</div>
        <div class="form-field full"><label class="chk"><input type="checkbox" id="bZonesOnly" ${blk.zonesOnly !== false && (blk.zones || []).length ? 'checked' : ''}> Limiter strictement aux sous-zones cochées (ignorer le filtre TAG ci-dessous)</label></div>
        <div class="form-field full"><label>Filtre TAG (Regex optionnel)</label><input id="bPattern" value="${esc(blk.tagPattern || '')}" placeholder="Ex: G_SC_|G_ML_|G_RD_2[5-9]"></div>
        <div class="form-field full"><label>Tâches à réaliser (une par ligne, format « English / Français »)</label><textarea id="bScopes" rows="6" placeholder="Motor dust cleaning / Dépoussiérage moteurs">${esc((blk.scopes || []).join('\n'))}</textarea></div>
        <div class="form-field full"><label>Notes / Consignes</label><textarea id="bNotes">${esc(blk.notes || '')}</textarea></div>
        <div class="form-field"><label>Statut du bloc</label><select id="bActive"><option value="true" ${blk.active !== false ? 'selected' : ''}>Actif</option><option value="false" ${blk.active === false ? 'selected' : ''}>Désactivé</option></select></div>
        ${!isNew ? `<div class="form-field"><label>&nbsp;</label><button type="button" class="btn btn-danger" id="delBlkBtn">Supprimer ce bloc</button></div>` : ''}
      </div>
    `, () => {
      if (!guardLock()) return false;
      pushUndo('Modification de bloc');
      const title = $('#bTitle').value.trim();
      if (!title) { alert('Titre obligatoire'); return false; }
      const obj = {
        ...blk,
        id: blk.id || uid('BLK'),
        title,
        day: +$('#bDay').value,
        kind: $('#bKind').value,
        area: $('#bArea').value,
        periodicity: $('#bPer').value.trim(),
        hours: +$('#bHrs').value || 1,
        team: $('#bTeam').value,
        slot: $('#bSlot').value,
        type: $('#bType').value,
        techs: blk.techs || [],
        equipTags: $('#bEquip').value.split(/[|,;\n]/).map(s => s.trim()).filter(Boolean),
        weekOf: $('#bWeekOnly').value ? (blk.weekOf || weekStartStr()) : '',
        validator: $('#bValidator').value,
        trade: $('#bTrade').value.trim(),
        loto: $('#bLoto').value === 'true',
        zones: readZonePicker('bZones'),
        tagPattern: $('#bPattern').value.trim(),
        zonesOnly: !!$('#bZonesOnly').checked,
        scopes: $('#bScopes').value.split(/\n/).map(s => s.trim()).filter(Boolean),
        notes: $('#bNotes').value.trim(),
        active: $('#bActive').value === 'true'
      };
      delete obj.tech; delete obj.extraTechs;
      if (obj.weekOf) obj.techs = readTechPicker('bTechs'); else setBlockTechs(obj, readTechPicker('bTechs'));
      const idx = db.weeklyMatrix.findIndex(x => x.id === obj.id);
      if (idx >= 0) db.weeklyMatrix[idx] = obj;
      else db.weeklyMatrix.push(obj);
      audit(isNew ? 'Bloc weekly ajouté' : 'Bloc weekly modifié', `${obj.title} (${S.DAYS[obj.day].fr})`);
      save(); render();
      toast('Planning weekly mis à jour');
    });
    // Sélecteur de sous-zones : se met à jour quand l'area change ou quand on affiche toutes les areas
    const zRefresh = (showAll) => {
      const cur = readZonePicker('bZones');
      $('#bZones').outerHTML = zonePickerHtml('bZones', $('#bArea').value, cur, showAll);
      bindZonePicker();
    };
    const zCount = () => {
      const el = $('#bZonesCount'); if (!el) return;
      const t = { ...blk, zones: readZonePicker('bZones'), tagPattern: $('#bPattern').value.trim(), zonesOnly: !!$('#bZonesOnly')?.checked, equipTags: $('#bEquip').value.split(/[|,;\n]/).map(x => x.trim()).filter(Boolean) };
      el.textContent = `· ${matchBlockAssetsRaw(t).length} équipement(s) couverts`;
    };
    function bindZonePicker() {
      $('#bZones').querySelectorAll('input').forEach(i => i.addEventListener('change', zCount));
      $('#bZones').querySelector('[data-zall]')?.addEventListener('change', e => zRefresh(e.target.checked));
      $('#bZones').querySelector('[data-znone]')?.addEventListener('click', () => { $('#bZones').querySelectorAll('input[type=checkbox][value]').forEach(i => i.checked = false); const o = $('#bZonesOther'); if (o) o.value = ''; zCount(); });
      zCount();
    }
    bindZonePicker();
    $('#bArea')?.addEventListener('change', () => zRefresh(false));
    $('#bPattern')?.addEventListener('input', zCount); $('#bZonesOnly')?.addEventListener('change', zCount); $('#bEquip')?.addEventListener('input', zCount);
    if ($('#delBlkBtn')) {
      $('#delBlkBtn').onclick = () => {
        if (!confirm('Supprimer ce bloc du planning ?') || !guardLock()) return;
        pushUndo('Suppression de bloc');
        db.weeklyMatrix = db.weeklyMatrix.filter(x => x.id !== blk.id);
        audit('Bloc weekly supprimé', blk.title);
        save(); closeModal(); render();
      };
    }
  }

  function openBlockAssetsModal(blk) {
    const matched = matchBlockAssets(blk);
    modal(`Équipements couverts — ${esc(blk.title)} (${matched.length})`, `
      <p class="small muted">${esc(blk.notes || '')}</p>
      <div class="table-wrap" style="max-height:55vh">
        <table class="data-table">
          <thead><tr><th>TAG</th><th>Désignation</th><th>Zone</th><th>Type</th><th>Actions</th></tr></thead>
          <tbody>
            ${matched.map(a => `<tr>
              <td><strong>${esc(a.tag)}</strong></td>
              <td class="small">${esc(a.name)}</td>
              <td class="small">${esc(a.zone)}</td>
              <td>${pill(a.type, 'teal')}</td>
              <td>
                <div class="actions">
                  <button class="btn btn-xs btn-primary" data-m-check="${esc(a.tag)}">☑ Checklist</button>
                  <button class="btn btn-xs btn-amber" data-m-di="${esc(a.tag)}">＋ DI</button>
                  <button class="btn btn-xs btn-outline" data-m-asset="${esc(a.id)}">Fiche</button>
                </div>
              </td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">Aucun équipement lié. Modifiez le filtre zone ou TAG du bloc.</td></tr>'}
          </tbody>
        </table>
      </div>
    `, null, 'Fermer', true);

    $$('[data-m-check]').forEach(b => b.onclick = () => { closeModal(); openChecklistRunner(b.dataset.mCheck); });
    $$('[data-m-di]').forEach(b => b.onclick = () => { closeModal(); openDIForm({ equipment: b.dataset.mDi }); });
    $$('[data-m-asset]').forEach(b => b.onclick = () => { closeModal(); openAssetDetail(db.assets.find(a => a.id === b.dataset.mAsset)); });
  }

  function openPMForm(pm = {}) {
    const isNew = !pm.id;
    modal(isNew ? 'Nouvelle tâche préventive / périodicité' : 'Modifier tâche préventive', `
      <div class="form-grid">
        <div class="form-field full"><label>Titre de la tâche</label><input id="pmTitle" value="${esc(pm.title || '')}"></div>
        <div class="form-field"><label>Area</label><select id="pmArea">${areaList().map(a => `<option value="${esc(a.code)}" ${pm.area === a.code ? 'selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select></div>
        <div class="form-field"><label>Sous-zone</label><input id="pmZone" list="pmZoneList" value="${esc(pm.zone || '')}"><datalist id="pmZoneList">${areaList().flatMap(a => a.subareas).map(z => `<option value="${esc(z)}">`).join('')}</datalist></div>
        <div class="form-field"><label>TAG Équipement principal</label><input id="pmTag" list="assetTagList" value="${esc(pm.assetTag || '')}"></div>
        <div class="form-field"><label>Modèle de checklist lié</label>
          <select id="pmCk">${db.checklistModels.map(m => `<option value="${esc(m.id)}" ${pm.checklistId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Type de périodicité</label>
          <select id="pmPType">${['Quotidienne', 'Hebdomadaire', 'Mensuelle', 'Trimestrielle', 'Annuelle', 'Compteur (heures)', 'Conditionnelle'].map(x => `<option ${pm.periodicityType === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Intervalle jours (si calendaire)</label><input id="pmDays" type="number" min="1" value="${pm.intervalDays || 7}"></div>
        <div class="form-field"><label>Jour hebdo (si Hebdomadaire)</label>
          <select id="pmWDay"><option value="">Libre</option>${S.DAYS.map(d => `<option value="${d.idx}" ${String(pm.weekday) === String(d.idx) ? 'selected' : ''}>${d.fr}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Seuil compteur heures (si Compteur)</label><input id="pmHInt" type="number" min="0" value="${pm.hourInterval || 0}"></div>
        <div class="form-field"><label>Durée prévue (h)</label><input id="pmDur" type="number" step="0.25" min="0.25" value="${pm.duration || 2}"></div>
        <div class="form-field"><label>Responsable validation</label>${validatorSelect('pmValidator', pm.validator)}</div>
        <div class="form-field"><label>Métier</label><input id="pmTrade" value="${esc(pm.trade || 'Électricité & Instrumentation')}"></div>
        <div class="form-field"><label>Dernière exécution</label><input id="pmLast" type="date" value="${esc(pm.lastDone || todayStr())}"></div>
        <div class="form-field"><label>LOTO requis</label><select id="pmLoto"><option value="true" ${pm.loto ? 'selected' : ''}>Oui</option><option value="false" ${!pm.loto ? 'selected' : ''}>Non</option></select></div>
        <div class="form-field full"><label>Périmètre / Scopes (virgule)</label><input id="pmScopes" value="${esc((pm.scopes || []).join(', '))}"></div>
      </div>
      <datalist id="assetTagList">${db.assets.map(a => `<option value="${esc(a.tag)}">${esc(a.name)}</option>`).join('')}</datalist>
    `, () => {
      const title = $('#pmTitle').value.trim();
      if (!title) { alert('Titre obligatoire'); return false; }
      const obj = {
        ...pm,
        id: pm.id || uid('PM'),
        title,
        area: $('#pmArea').value,
        zone: $('#pmZone').value.trim(),
        assetTag: $('#pmTag').value.trim(),
        checklistId: $('#pmCk').value,
        periodicityType: $('#pmPType').value,
        intervalDays: +$('#pmDays').value || 7,
        weekday: $('#pmWDay').value === '' ? '' : +$('#pmWDay').value,
        hourInterval: +$('#pmHInt').value || 0,
        lastCounter: pm.lastCounter || 0,
        duration: +$('#pmDur').value || 1,
        validator: $('#pmValidator').value,
        trade: $('#pmTrade').value.trim(),
        lastDone: $('#pmLast').value || todayStr(),
        loto: $('#pmLoto').value === 'true',
        scopes: $('#pmScopes').value.split(',').map(s => s.trim()).filter(Boolean),
        active: pm.active !== false
      };
      const i = db.pmTasks.findIndex(x => x.id === obj.id);
      if (i >= 0) db.pmTasks[i] = obj;
      else db.pmTasks.push(obj);
      audit(isNew ? 'Tâche périodique créée' : 'Tâche périodique modifiée', obj.title);
      save(); render();
      toast('Tâche préventive enregistrée');
    });
  }

  function openDIForm(prefill = {}) {
    modal(prefill._edit ? `Modifier la DI ${esc(prefill.id)}` : 'Nouvelle Demande d’Intervention (DI)', `
      <div class="form-grid">
        <div class="form-field full"><label>Équipement / TAG</label><input id="diEq" list="diTags" value="${esc(prefill.equipment || '')}" placeholder="Tapez un TAG ou nom…"></div>
        <div class="form-field"><label>Urgence / Priorité</label>
          <select id="diUrg"><option>Normale / Normal</option><option>Haute / High</option><option ${prefill.urgency?.includes('Urg') ? 'selected' : ''}>Urgente / Urgent (Arrêt / Sécurité)</option></select>
        </div>
        <div class="form-field"><label>Demandeur</label><input id="diRep" value="${esc(db.settings.user)}"></div>
        <div class="form-field full"><label>Description de l’anomalie / Symptôme</label><textarea id="diDesc" placeholder="Décrivez le défaut constaté…">${esc(prefill.description || '')}</textarea></div>
        <div class="form-field full"><label>Photo terrain (optionnel)</label><input id="diPhoto" type="file" accept="image/*"></div>
      </div>
      <datalist id="diTags">${db.assets.map(a => `<option value="${esc(a.tag)}">${esc(a.name)}</option>`).join('')}</datalist>
    `, () => {
      const eq = $('#diEq').value.trim();
      const desc = $('#diDesc').value.trim();
      if (!eq || !desc) { alert('Équipement et description obligatoires'); return false; }
      const dup = db.requests.find(r => r.equipment === eq && !['Clôturée', 'Rejetée'].includes(r.status));
      if (!prefill._edit && dup && !confirm(`Une DI ouverte (${dup.id}) existe déjà sur ${eq}. Créer quand même ?`)) return false;
      const a0 = assetByTag(eq);
      if (prefill._edit) {
        const ex = db.requests.find(x => x.id === prefill.id); if (!ex) return true;
        Object.assign(ex, { equipment: eq, area: a0.areaGroup || ex.area, zone: a0.zone || ex.zone, urgency: $('#diUrg').value, reporter: $('#diRep').value.trim() || ex.reporter, description: desc, photo: $('#diPhoto').dataset.b64 || ex.photo || '' });
        audit('DI modifiée', ex.id); save(); render(); toast(`${ex.id} modifiée`); return true;
      }
      const a = assetByTag(eq);
      const obj = {
        id: 'DI-' + new Date().getFullYear() + '-' + String(db.requests.length + 1).padStart(4, '0'),
        createdAt: todayStr(),
        equipment: eq,
        area: a.areaGroup || 'GRA',
        zone: a.zone || '',
        urgency: $('#diUrg').value,
        reporter: $('#diRep').value.trim() || db.settings.user,
        description: desc,
        photo: $('#diPhoto').dataset.b64 || '',
        status: 'Nouvelle'
      };
      db.requests.unshift(obj);
      audit('DI créée', `${obj.id} sur ${eq}`);
      save(); render();
      toast(`${obj.id} enregistrée`);
    });
    if (prefill._edit) { const u = $('#diUrg'); [...u.options].forEach(op => { if (op.text === prefill.urgency) u.value = op.value || op.text; }); $('#diRep').value = prefill.reporter || ''; }
    $('#diPhoto')?.addEventListener('change', e => {
      const f = e.target.files?.[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => { e.target.dataset.b64 = fr.result; };
      fr.readAsDataURL(f);
    });
  }

  function openWOForm(ex = {}) {
    const isNew = !ex.id;
    const partsRows = (ex.partsUsed || []).map(p => `${p.code} × ${p.qty} (${p.qty * p.price} DH)`).join(', ');
    modal(isNew ? 'Nouvel Ordre de Travail (OT)' : `Ordre de Travail ${esc(ex.id)}`, `
      <div class="form-grid">
        <div class="form-field"><label>Équipement TAG</label><input id="wEq" list="woTags" value="${esc(ex.equipment || '')}"></div>
        <div class="form-field"><label>Type d’OT</label>
          <select id="wType">${['Préventif / Preventive', 'Correctif / Corrective', 'Inspection / Ronde', 'Étalonnage / Calibration', 'Sécurité / Safety', 'Amélioratif / Improvement'].map(x => `<option ${ex.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        </div>
        <div class="form-field full"><label>Titre / Tâche</label><input id="wTitle" value="${esc(ex.title || '')}"></div>
        <div class="form-field"><label>Date planifiée</label><input id="wDate" type="date" value="${esc(ex.planned || db.settings.weekStart)}"></div>
        <div class="form-field"><label>Shift</label><select id="wShift">${['Normal', ...S.SLOTS.slice(1).map(s => s.label)].map(x => `<option ${ex.shift === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="form-field"><label>Équipe</label><select id="wTeam">${db.teams.map(x => `<option ${ex.team === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="form-field"><label>Technicien assigné</label><select id="wTech"><option value="">— Non assigné —</option>${executors().map(s => `<option ${ex.tech === s.name ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="form-field"><label>Responsable validation</label>${validatorSelect('wValidator', ex.validator)}</div>
        <div class="form-field"><label>Métier</label><select id="wTrade">${['Électricité', 'Instrumentation', 'Électricité & Instrumentation', 'Mécanique', 'HSE'].map(x => `<option ${ex.trade === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="form-field"><label>Durée (h)</label><input id="wDur" type="number" step="0.25" min="0.25" value="${ex.duration || 2}"></div>
        <div class="form-field"><label>Priorité</label><select id="wPri">${['Normale / Normal', 'Haute / High', 'Urgente / Urgent', 'Basse / Low'].map(x => `<option ${ex.priority === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="form-field"><label>Statut (Workflow)</label><select id="wStatus">${WO_STATUSES.map(x => `<option ${ex.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="form-field"><label>LOTO requis</label><select id="wLoto"><option value="false" ${!ex.loto ? 'selected' : ''}>Non</option><option value="true" ${ex.loto ? 'selected' : ''}>Oui (Consignation bloquante)</option></select></div>
        <div class="form-field"><label>Validation LOTO / Permis (HSE)</label>
          <div style="display:flex;gap:10px;align-items:center;padding-top:6px">
            <label><input type="checkbox" id="wLotoVal" ${ex.lotoValidated ? 'checked' : ''}> LOTO validé</label>
            <label><input type="checkbox" id="wPermVal" ${ex.permitValidated ? 'checked' : ''}> Permis validé</label>
          </div>
        </div>
        <div class="form-field"><label>Sortir pièce du stock</label>
          <div style="display:flex;gap:6px">
            <select id="wPartPick" class="field" style="flex:1"><option value="">— Aucune —</option>${db.parts.map(p => `<option value="${esc(p.id)}">${esc(p.code)} (${p.qty} dispo)</option>`).join('')}</select>
            <input id="wPartQty" type="number" min="1" value="1" style="width:65px">
          </div>
        </div>
        <div class="form-field full"><label>Pièces déjà consommées</label><input readonly value="${esc(partsRows || 'Aucune pièce sortie')}"></div>
        <div class="form-field full"><label>Gamme / Étapes de travail</label><textarea id="wSteps">${esc(ex.steps || '')}</textarea></div>
        <div class="form-field full"><label>Sécurité & Critère d’acceptation</label><textarea id="wSafety">${esc(ex.safety || 'Port EPI, LOTO si intervention intrusive.')}</textarea></div>
        <div class="form-field"><label>Symptôme (obligatoire si Correctif clôturé)</label>
          <select id="wSym"><option value="">—</option>${S.FAILURE_CODES.symptoms.map(x => `<option ${ex.symptom === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Cause</label>
          <select id="wCau"><option value="">—</option>${S.FAILURE_CODES.causes.map(x => `<option ${ex.cause === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Remède</label>
          <select id="wRem"><option value="">—</option>${S.FAILURE_CODES.remedies.map(x => `<option ${ex.remedy === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>Coût total calculé</label><input readonly value="${ex.id ? woCost(ex).toLocaleString('fr-FR') + ' DH' : 'Calculé à l’enregistrement'}"></div>
        <div class="form-field full"><label>Observations / Suivi</label><textarea id="wFollow">${esc(ex.followup || '')}</textarea></div>
      </div>
      <datalist id="woTags">${db.assets.map(a => `<option value="${esc(a.tag)}">${esc(a.name)}</option>`).join('')}</datalist>
    `, () => {
      const eq = $('#wEq').value.trim();
      const title = $('#wTitle').value.trim();
      const st = $('#wStatus').value;
      const loto = $('#wLoto').value === 'true';
      const lotoVal = $('#wLotoVal').checked;
      const permVal = $('#wPermVal').checked;
      const type = $('#wType').value;
      const sym = $('#wSym').value;
      const cau = $('#wCau').value;
      const rem = $('#wRem').value;

      if (!eq || !title) { alert('Équipement et titre obligatoires'); return false; }
      if (loto && /(Libéré|En cours|Released|In progress)/i.test(st) && (!lotoVal || !permVal)) {
        alert('Blocage Sécurité (OT-06 / SE-04) : cet OT exige LOTO et Permis validés avant de passer à Libéré ou En cours.');
        return false;
      }
      if (/Correctif/i.test(type) && /Clôturé|Closed/i.test(st) && (!sym || !cau || !rem)) {
        alert('Blocage Clôture (OT-05) : renseignez Symptôme, Cause et Remède pour clôturer un OT correctif.');
        return false;
      }

      const partsUsed = [...(ex.partsUsed || [])];
      const pickId = $('#wPartPick').value;
      const pickQty = Math.max(1, +$('#wPartQty').value || 1);
      if (pickId) {
        const part = db.parts.find(p => p.id === pickId);
        if (part) {
          if (part.qty < pickQty) { alert(`Stock insuffisant pour ${part.code}`); return false; }
          part.qty -= pickQty;
          partsUsed.push({ id: part.id, code: part.code, name: part.name, qty: pickQty, price: part.price });
          db.stockMoves.unshift({ date: todayStr(), part: part.code, type: 'Sortie OT', qty: pickQty, ref: ex.id || 'Nouvel OT' });
          if (part.qty <= part.min) toast(`Alerte stock mini : ${part.code} (${part.qty} restants)`);
        }
      }

      const obj = {
        ...ex,
        id: ex.id || uid('OT'),
        equipment: eq,
        type,
        title,
        planned: $('#wDate').value,
        shift: $('#wShift').value,
        team: $('#wTeam').value,
        tech: $('#wTech').value,
        validator: $('#wValidator').value,
        trade: $('#wTrade').value,
        duration: +$('#wDur').value || 1,
        priority: $('#wPri').value,
        status: st,
        loto,
        lotoValidated: lotoVal,
        permitValidated: permVal,
        partsUsed,
        laborRate: ex.laborRate || 160,
        extraCost: ex.extraCost || 0,
        steps: $('#wSteps').value.trim(),
        safety: $('#wSafety').value.trim(),
        symptom: sym,
        cause: cau,
        remedy: rem,
        followup: $('#wFollow').value.trim()
      };
      if (loto && lotoVal && !db.lotoLogs.find(l => l.woId === obj.id && l.status === 'Consigné')) {
        db.lotoLogs.unshift({ id: uid('LOTO'), woId: obj.id, tag: eq, date: todayStr(), by: db.settings.user, points: 'Isolation ' + eq, vat: true, status: 'Consigné' });
      }
      const idx = db.workorders.findIndex(o => o.id === obj.id);
      if (idx >= 0) db.workorders[idx] = obj;
      else db.workorders.unshift(obj);
      audit(isNew ? 'OT créé' : 'OT mis à jour', `${obj.id} (${obj.status})`);
      save(); render();
      toast(`${obj.id} enregistré`);
    }, 'Enregistrer OT', true);
  }

  function openAssetDetail(assetObj) {
    if (!assetObj) return;
    const isNew = !assetObj.id;
    const wos = isNew ? [] : db.workorders.filter(w => w.equipment === assetObj.tag);
    const hist = isNew ? [] : db.history.filter(h => (h.equipment || '').toUpperCase().includes(assetObj.tag.replace(/_/g, '-').toUpperCase()) || (h.equipment || '').toUpperCase().includes(assetObj.tag.toUpperCase()));
    const comps = assetObj.components || [];

    modal(isNew ? 'Nouvel Équipement' : `Fiche Équipement — ${esc(assetObj.tag)}`, `
      <div class="qr-card" style="margin-bottom:14px">
        ${svgQR(assetObj.tag || 'NEW', 84)}
        <div style="flex:1">
          <strong>${esc(assetObj.tag || 'Nouveau TAG')}</strong> · ${esc(assetObj.name || '')}<br>
          <span class="small muted">MP2: ${esc(assetObj.mp2Code || '—')} · Area ${esc(assetObj.areaGroup || 'GRA')} / ${esc(assetObj.zone || '—')} · Ronde : ${esc(assetObj.roundDay || '—')}</span>
          <div class="actions" style="margin-top:8px">
            ${!isNew ? `<button type="button" class="btn btn-xs btn-primary" id="aRunCk">☑ Checklist</button>
            <button type="button" class="btn btn-xs btn-amber" id="aNewDi">＋ DI</button>
            <button type="button" class="btn btn-xs btn-outline" id="aPrintQr">🖨 Imprimer QR</button>` : ''}
          </div>
        </div>
      </div>

      <div class="form-grid">
        <div class="form-field"><label>TAG</label><input id="aTag" value="${esc(assetObj.tag || '')}"></div>
        <div class="form-field"><label>Code MP2</label><input id="aMp2" value="${esc(assetObj.mp2Code || assetObj.id || '')}"></div>
        <div class="form-field full"><label>Désignation FR / EN</label><input id="aName" value="${esc(assetObj.name || '')}" placeholder="Ex : Convoyeur à bande BC3 / Belt conveyor BC3"></div>
        <div class="form-field"><label>Classe</label><select id="aClass"><option ${assetObj.class === 'Equipment' ? 'selected' : ''}>Equipment</option><option ${assetObj.class === 'Instrumentation' ? 'selected' : ''}>Instrumentation</option></select></div>
        <div class="form-field"><label>Type</label><input id="aType" value="${esc(assetObj.type || '')}"></div>
        ${areaSubPickerHtml('a', assetObj.areaGroup || S.areaGroup(assetObj.area), assetObj.zone || '')}
        <div class="form-field"><label>Puissance (kW)</label><input id="aPower" type="number" step="0.01" value="${assetObj.power || ''}"></div>
        <div class="form-field"><label>Tension</label><select id="aVolt">${['400 V', '690 V', '6000 V', '24 VDC / 4-20 mA'].map(v => `<option ${(assetObj.voltage || assetObj.specs?.voltage || '400 V') === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="form-field"><label>Courant nominal In (A) — moteur</label><input id="aIn" type="number" step="0.1" min="0" value="${assetObj.nominalCurrent ?? ''}" placeholder="vide = calcul auto (P, U)"><span class="small muted">Saisir la valeur de la plaque signalétique ; laissez vide pour le calcul automatique.</span></div>
        <div class="form-field"><label>Équipe responsable</label><select id="aTeam">${db.teams.map(x => `<option ${assetObj.team === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="form-field"><label>Criticité</label><select id="aCrit"><option ${assetObj.criticality === 'A' ? 'selected' : ''}>A</option><option ${assetObj.criticality === 'B' ? 'selected' : ''}>B</option><option ${assetObj.criticality === 'C' ? 'selected' : ''}>C</option></select></div>
        <div class="form-field"><label>État exploitation</label><select id="aState">${['En service', 'Arrêté', 'En réserve', 'Déclassé'].map(x => `<option ${assetObj.state === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="form-field"><label>Compteur heures de marche</label><input id="aHours" type="number" value="${assetObj.hoursRun || 0}"></div>
      </div>

      ${!isNew ? `<div style="margin-top:16px">
        <div class="section-head"><h2>Composants rattachés (${comps.length})</h2><button type="button" class="btn btn-xs btn-outline" id="addCompBtn">＋ Composant (Moteur, AU, Sectionneur, Caméra…)</button></div>
        <div class="mini-list">
          ${comps.map((c, ci) => `<div class="mini-row">${pill(c.type, 'teal')}<span><strong>${esc(c.name)}</strong>${c.nominalCurrent ? ` · In ${esc(c.nominalCurrent)} A` : ''}${c.power ? ` · ${esc(c.power)} kW` : ''}</span><span style="margin-left:auto"><button type="button" class="btn btn-xs btn-outline" data-comp-edit="${ci}">✎</button> <button type="button" class="btn btn-xs btn-outline" data-comp-del="${ci}">✕</button></span></div>`).join('') || '<div class="small muted">Aucun composant</div>'}
        </div>
      </div>
      <div style="margin-top:14px">
        <h2>Historique récent (${wos.length} OT · ${hist.length} rapports terrain)</h2>
        <div class="mini-list">
          ${wos.slice(0, 4).map(w => `<div class="mini-row">${pill(w.id, 'blue')}<span>${fmt(w.planned)} · ${esc(w.title)} (${esc(w.status)})</span></div>`).join('')}
          ${hist.slice(0, 4).map(h => `<div class="mini-row">${pill(h.workType, 'gray')}<span>${fmt(h.date)} · ${esc(h.description)}</span></div>`).join('')}
        </div>
      </div>` : ''}
    `, () => {
      const tag = $('#aTag').value.trim();
      const name = $('#aName').value.trim();
      if (!tag || !name) { alert('TAG et désignation obligatoires'); return false; }
      const pick = readAreaSub('a');
      if (!pick) return false;
      const inVal = $('#aIn').value;
      const volt = $('#aVolt').value;
      const raw = {
        ...assetObj,
        id: assetObj.id || uid('EQ'),
        tag,
        mp2Code: $('#aMp2').value.trim(),
        name,
        class: $('#aClass').value,
        type: $('#aType').value.trim(),
        code: $('#aType').value.trim(),
        area: pick.code,
        areaGroup: pick.code,
        zone: pick.sub,
        power: $('#aPower').value,
        voltage: volt,
        nominalCurrent: inVal === '' ? '' : +inVal,
        team: $('#aTeam').value,
        specs: { ...(assetObj.specs || {}), voltage: volt, nominalCurrent: inVal === '' ? '' : +inVal },
        criticality: $('#aCrit').value,
        state: $('#aState').value,
        hoursRun: +$('#aHours').value || 0
      };
      applyAreaSub(pick);
      const enriched = S.enrichAssets([raw], true)[0];
      // L'affectation choisie par l'utilisateur est prioritaire (aucune normalisation automatique)
      enriched.area = pick.code; enriched.areaGroup = pick.code; enriched.zone = pick.sub;
      enriched.areaLabel = `${pick.code} · ${areaName(pick.code)}`;
      (enriched.components || []).forEach(c => {
        if (/moteur|motor/i.test(c.type || '') && !c.manual) { c.power = enriched.power || ''; c.nominalCurrent = enriched.nominalCurrent; }
      });
      const idx = db.assets.findIndex(x => x.id === enriched.id);
      if (idx >= 0) db.assets[idx] = enriched;
      else db.assets.unshift(enriched);
      audit(isNew ? 'Équipement ajouté' : 'Équipement modifié', enriched.tag);
      save(); render();
      toast(`Fiche ${enriched.tag} enregistrée`);
    }, 'Enregistrer fiche', true);

    wireAreaSubPicker('a', assetObj.zone || '');
    $$('[data-comp-del]').forEach(b => b.onclick = () => {
      if (!confirm('Supprimer ce composant ?')) return;
      assetObj.components.splice(+b.dataset.compDel, 1);
      save(); openAssetDetail(assetObj);
    });
    $$('[data-comp-edit]').forEach(b => b.onclick = () => {
      const c = assetObj.components[+b.dataset.compEdit];
      const n = prompt('Désignation du composant :', c.name); if (n === null) return;
      c.name = n.trim() || c.name;
      if (/moteur|motor/i.test(c.type || '')) {
        const kw = prompt('Puissance (kW) :', c.power ?? ''); if (kw !== null) c.power = kw === '' ? '' : +kw;
        const a = prompt('Courant nominal In (A) — plaque signalétique :', c.nominalCurrent ?? ''); if (a !== null) c.nominalCurrent = a === '' ? '' : +a;
      }
      c.manual = true;
      save(); openAssetDetail(assetObj);
    });
    $('#aRunCk')?.addEventListener('click', () => { closeModal(); openChecklistRunner(assetObj.tag); });
    $('#aNewDi')?.addEventListener('click', () => { closeModal(); openDIForm({ equipment: assetObj.tag }); });
    $('#aPrintQr')?.addEventListener('click', () => window.print());
    $('#addCompBtn')?.addEventListener('click', () => {
      const t = prompt('Type composant (Moteur, Sectionneur, AU, AU câble, Caméra, Instrument, VFD) :');
      if (!t) return;
      const n = prompt('Désignation du composant :', `${t} ${assetObj.tag}`);
      if (!n) return;
      assetObj.components = assetObj.components || [];
      const comp = { id: uid('CMP'), type: t.trim(), name: n.trim(), state: 'En service' };
      if (/moteur|motor/i.test(comp.type)) {
        const a = prompt('Courant nominal In (A) :', assetObj.nominalCurrent ?? ''); comp.nominalCurrent = a ? +a : '';
        comp.power = assetObj.power || ''; comp.manual = true;
      }
      assetObj.components.push(comp);
      save(); openAssetDetail(assetObj);
    });
  }

  function openChecklistRunner(defaultTag = '', defaultModelId = '') {
    const eq = defaultTag ? assetByTag(defaultTag) : db.assets[0];
    const guessModel = defaultModelId || (
      /COMP/i.test(eq?.tag) ? 'CK-COMP' :
      /HVAC/i.test(eq?.tag) ? 'CK-HVAC' :
      /SE-/i.test(eq?.tag) ? 'CK-SE-BT' :
      eq?.class === 'Instrumentation' ? 'CK-INST' : 'CK-MTR'
    );

    let state = { tag: eq?.tag || '', modelId: guessModel, mode: 'run', lang: 'both', results: {} };

    function paintRunner() {
      const m = db.checklistModels.find(x => x.id === state.modelId) || db.checklistModels[0];
      const items = m.items.filter(it => it.mode === 'both' || it.mode === state.mode);
      modal(`Saisie Checklist Bilingue FR/EN — ${esc(m.name)}`, `
        <div class="form-grid" style="margin-bottom:14px">
          <div class="form-field"><label>Équipement (TAG)</label><input id="ckTag" list="ckTags" value="${esc(state.tag)}"></div>
          <div class="form-field"><label>Modèle de checklist</label>
            <select id="ckModel">${db.checklistModels.map(x => `<option value="${esc(x.id)}" ${x.id === state.modelId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
          </div>
          <div class="form-field"><label>État / Mode</label>
            <select id="ckMode"><option value="run" ${state.mode === 'run' ? 'selected' : ''}>En marche / Running</option><option value="stop" ${state.mode === 'stop' ? 'selected' : ''}>À l’arrêt (LOTO obligatoire) / Stopped</option></select>
          </div>
          <div class="form-field"><label>Langue</label>
            <select id="ckLang"><option value="both" ${state.lang === 'both' ? 'selected' : ''}>FR + EN</option><option value="fr" ${state.lang === 'fr' ? 'selected' : ''}>Français</option><option value="en" ${state.lang === 'en' ? 'selected' : ''}>English</option></select>
          </div>
        </div>
        <datalist id="ckTags">${db.assets.map(a => `<option value="${esc(a.tag)}">${esc(a.name)}</option>`).join('')}</datalist>

        <div>
          ${items.map(it => {
            const r = state.results[it.num] || { status: '', val: '', note: '' };
            return `<div class="check-item ${r.status === 'Fait' ? 'pass' : r.status === 'Non fait' ? 'fail' : ''} ${it.safetyLock && state.mode === 'stop' ? 'safety-lock' : ''}">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
                <strong>${it.num} · ${esc(it.elem)}</strong>
                ${it.safetyLock ? pill('Sécurité obligatoire', 'orange') : ''}
              </div>
              <div style="margin-top:4px">
                ${state.lang !== 'en' ? `<div>${esc(it.fr)}</div>` : ''}
                ${state.lang !== 'fr' ? `<div class="small muted">${esc(it.en)}</div>` : ''}
              </div>
              <div class="check-actions">
                <button type="button" class="glove-btn ok ${r.status === 'Fait' ? 'active' : ''}" data-ck-set="${it.num}:Fait">✓ Fait</button>
                <button type="button" class="glove-btn ko ${r.status === 'Non fait' ? 'active' : ''}" data-ck-set="${it.num}:Non fait">✕ Non fait</button>
                <button type="button" class="glove-btn na ${r.status === 'N/A' ? 'active' : ''}" data-ck-set="${it.num}:N/A">N/A</button>
                ${it.measure ? `<input class="field" style="width:150px" type="number" step="0.1" placeholder="${esc(it.measure.label)} (${esc(it.measure.unit)})" value="${esc(r.val)}" data-ck-val="${it.num}">` : ''}
                <input class="field" style="flex:1;min-width:160px" placeholder="Remarque…" value="${esc(r.note)}" data-ck-note="${it.num}">
              </div>
            </div>`;
          }).join('')}
        </div>
        <label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="ckAutoDi" checked> Créer automatiquement une Demande d’Intervention (DI) pour chaque anomalie (« Non fait » ou mesure hors seuil)</label>
      `, () => {
        const tag = $('#ckTag').value.trim();
        if (!tag) { alert('TAG équipement obligatoire'); return false; }
        const lockedMissing = items.some(it => it.safetyLock && state.mode === 'stop' && state.results[it.num]?.status !== 'Fait');
        if (lockedMissing) {
          alert('Sécurité (CK-05) : en mode À l’arrêt, les tâches de sécurité/LOTO/VAT doivent être validées « Fait ».');
          return false;
        }
        const anomalies = [];
        items.forEach(it => {
          const r = state.results[it.num] || {};
          if (r.status === 'Non fait') anomalies.push(`${it.elem}: ${it.fr} (${r.note || 'Non fait'})`);
          if (it.measure && r.val !== '' && Number(r.val) >= it.measure.alarm) {
            anomalies.push(`${it.measure.label} hors seuil alarme (${r.val} ${it.measure.unit} ≥ ${it.measure.alarm})`);
          }
        });
        db.checklistsDone.unshift({
          id: uid('CHK'),
          date: todayStr(),
          modelId: m.id,
          modelName: m.name,
          equipment: tag,
          mode: state.mode,
          lang: state.lang,
          items: items.map(it => ({ num: it.num, elem: it.elem, ...(state.results[it.num] || { status: 'N/A' }) })),
          signedBy: db.settings.user,
          signedAt: new Date().toLocaleString('fr-FR'),
          hasAnomaly: anomalies.length > 0
        });
        if (anomalies.length && $('#ckAutoDi').checked) {
          const a = assetByTag(tag);
          db.requests.unshift({
            id: 'DI-' + new Date().getFullYear() + '-' + String(db.requests.length + 1).padStart(4, '0'),
            createdAt: todayStr(),
            equipment: tag,
            area: a.areaGroup || 'GRA',
            zone: a.zone || '',
            urgency: 'Haute / High',
            reporter: db.settings.user + ' (Checklist)',
            description: 'Anomalie checklist : ' + anomalies.join(' | '),
            status: 'Nouvelle'
          });
        }
        audit('Checklist saisie', `${tag} · ${m.id} (${anomalies.length} anomalie(s))`);
        save(); render();
        toast(anomalies.length ? `Checklist enregistrée + ${anomalies.length} anomalie(s) convertie(s) en DI` : 'Checklist enregistrée conforme');
      }, 'Signer & Enregistrer Checklist', true);

      $('#ckTag').onchange = e => { state.tag = e.target.value; };
      $('#ckModel').onchange = e => { state.modelId = e.target.value; paintRunner(); };
      $('#ckMode').onchange = e => { state.mode = e.target.value; paintRunner(); };
      $('#ckLang').onchange = e => { state.lang = e.target.value; paintRunner(); };
      $$('[data-ck-set]').forEach(b => b.onclick = () => {
        const [num, st] = b.dataset.ckSet.split(':');
        state.results[num] = { ...(state.results[num] || {}), status: st };
        paintRunner();
      });
      $$('[data-ck-val]').forEach(inp => inp.oninput = () => {
        const num = inp.dataset.ckVal;
        state.results[num] = { ...(state.results[num] || {}), val: inp.value };
      });
      $$('[data-ck-note]').forEach(inp => inp.oninput = () => {
        const num = inp.dataset.ckNote;
        state.results[num] = { ...(state.results[num] || {}), note: inp.value };
      });
    }
    paintRunner();
  }

  function openQRModal() {
    modal('Scanner / Rechercher QR Équipement', `
      <div class="form-field full">
        <label>Code scanné ou TAG équipement</label>
        <input id="qrInput" list="qrTags" placeholder="Ex: G_SC_1, G_RD_25, COMP-01, SE-GRA-MCC…">
      </div>
      <datalist id="qrTags">${db.assets.map(a => `<option value="${esc(a.tag)}">${esc(a.name)}</option>`).join('')}</datalist>
      <div id="qrPreview" style="margin-top:14px"></div>
    `, null);
    $('#qrInput').oninput = e => {
      const val = e.target.value.trim();
      const found = db.assets.find(a => a.tag.toLowerCase() === val.toLowerCase() || a.mp2Code?.toLowerCase() === val.toLowerCase());
      if (!found) { $('#qrPreview').innerHTML = val ? '<p class="small muted">Aucun équipement exact trouvé…</p>' : ''; return; }
      $('#qrPreview').innerHTML = `<div class="qr-card">
        ${svgQR(found.tag, 76)}
        <div>
          <strong>${esc(found.tag)}</strong> — ${esc(found.name)}<br>
          <span class="small muted">${esc(found.areaGroup)} · ${esc(found.zone)} · Criticité ${esc(found.criticality)}</span>
          <div class="actions" style="margin-top:8px">
            <button type="button" class="btn btn-xs btn-primary" id="qrOpen">Ouvrir fiche</button>
            <button type="button" class="btn btn-xs btn-primary" id="qrCk">☑ Checklist</button>
            <button type="button" class="btn btn-xs btn-amber" id="qrDi">＋ DI</button>
          </div>
        </div>
      </div>`;
      $('#qrOpen').onclick = () => { closeModal(); openAssetDetail(found); };
      $('#qrCk').onclick = () => { closeModal(); openChecklistRunner(found.tag); };
      $('#qrDi').onclick = () => { closeModal(); openDIForm({ equipment: found.tag }); };
    };
  }

  // ==================== ACTIONS ====================

  function generateWeeklyWOs() {
    const start = db.settings.weekStart || nextMonday();
    let created = 0;
    weekBlocks().filter(b => b.active).forEach(blk => {
      const planned = addDays(start, blk.day);
      const names = blockTechs(blk, planned);
      const exists = db.workorders.some(w => w.blockId === blk.id && w.planned === planned);
      if (exists) return;
      const matched = matchBlockAssets(blk);
      const mainTag = matched[0]?.tag || blk.area;
      db.workorders.push({
        id: 'OT-' + start.replace(/-/g, '').slice(2) + '-' + String(db.workorders.length + 1).padStart(3, '0'),
        origin: 'Plan weekly',
        blockId: blk.id,
        equipment: mainTag,
        title: `${blk.title} (${matched.length} équipements)`,
        type: { 'Correctif': 'Correctif / Corrective', 'Inspection': 'Inspection / Ronde' }[blk.type] || 'Préventif / Preventive',
        slot: blk.slot || 'NORMAL',
        trade: blk.trade || 'Électricité & Instrumentation',
        team: blk.team || db.teams[0],
        tech: names.join(', '),
        planned,
        shift: slotById(blk.slot || 'NORMAL').label,
        duration: Number(blk.hours) || 1,
        priority: blk.warning ? 'Haute / High' : 'Normale / Normal',
        status: 'Planifié / Planned',
        loto: !!blk.loto,
        lotoValidated: !blk.loto,
        permitValidated: !blk.loto,
        partsUsed: [],
        laborRate: 160,
        extraCost: 0,
        steps: `Périmètre : ${(blk.scopes || []).join(', ')}.\nZone : ${blk.area}.\nÉquipements ciblés (${matched.length}) : ${equipString(matched)}`,
        safety: blk.notes || 'Respecter LOTO et coordination production.',
        followup: ''
      });
      created++;
    });

    // Also include non-weekly due PM tasks
    const weekEnd = addDays(start, 6);
    db.pmTasks.filter(p => p.active && p.periodicityType !== 'Hebdomadaire' && p.periodicityType !== 'Quotidienne').forEach(p => {
      const due = computeNextDue(p);
      if (!due.overdue && !(due.date && due.date <= weekEnd)) return;
      if (db.workorders.some(w => w.pmId === p.id && w.planned >= start && w.planned <= weekEnd)) return;
      const planned = p.weekday !== '' ? addDays(start, +p.weekday) : start;
      db.workorders.push({
        id: 'OT-PM-' + String(db.workorders.length + 1).padStart(3, '0'),
        origin: 'Plan périodique',
        pmId: p.id,
        equipment: p.assetTag || p.zone,
        title: `[${p.periodicityType}] ${p.title}`,
        type: 'Préventif / Preventive',
        trade: p.trade,
        team: db.teams[0],
        planned,
        shift: 'Normal',
        duration: p.duration,
        priority: due.overdue ? 'Haute / High' : 'Normale / Normal',
        status: 'Planifié / Planned',
        loto: !!p.loto,
        lotoValidated: !p.loto,
        permitValidated: !p.loto,
        partsUsed: [],
        laborRate: 160,
        extraCost: 0,
        steps: (p.scopes || []).join(', '),
        safety: 'Appliquer gamme sécurité et permis.',
        followup: ''
      });
      created++;
    });

    audit('Génération OT Weekly', `${created} OT créés pour semaine du ${start}`);
    save(); render();
    toast(created ? `${created} OT générés pour la semaine du ${fmt(start)}` : 'Tous les OT de la semaine sont déjà générés');
  }

  function exportWeeklyCSV() {
    const start = db.settings.weekStart || nextMonday();
    const rows = [
      ['Jour', 'Date', 'Poste', 'Nature', 'Tâche', 'Area', 'Sous-zones', 'Périodicité', 'Durée (h)', 'Équipements (TAG|TAG)', 'Techniciens', 'Scopes', 'Équipe', 'LOTO', 'Notes'],
      ...weekBlocks().filter(b => b.active).sort((a, b) => a.day - b.day || S.SLOTS.findIndex(s => s.id === (a.slot || 'NORMAL')) - S.SLOTS.findIndex(s => s.id === (b.slot || 'NORMAL'))).map(b => [
        S.DAYS[b.day]?.fr,
        addDays(start, b.day),
        slotById(b.slot || 'NORMAL').label,
        b.type || 'Préventif',
        b.title,
        b.area,
        [...new Set([...(b.zones || []), ...matchBlockAssets(b).map(x => x.zone).filter(Boolean)])].join(', '),
        b.periodicity,
        b.hours,
        equipString(matchBlockAssets(b)),
        blockTechs(b, addDays(start, b.day)).join(', '),
        (b.scopes || []).join(' | '),
        b.team,
        b.loto ? 'Oui' : 'Non',
        b.notes
      ])
    ];
    const csv = rows.map(r => r.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(';')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `plan-weekly-tsp3-${start}.csv`;
    a.click();
  }

  function exportJSON(dataObj, filename) {
    const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  function importJSON() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json';
    inp.onchange = () => {
      const f = inp.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const parsed = JSON.parse(r.result);
          if (!parsed.assets) throw new Error('Invalid');
          migrate(parsed, true);
          db = parsed;
          save(); render();
          toast('Sauvegarde JSON importée');
        } catch { toast('Fichier JSON invalide'); }
      };
      r.readAsText(f);
    };
    inp.click();
  }


  // ==================== AREAS & SOUS-ZONES ====================

  function areaList() {
    if (!db.areas) db.areas = S.buildAreasRegistry(db.assets, null);
    return db.areas;
  }
  function areaName(code) { return areaList().find(a => a.code === code)?.name || code; }
  function subsOf(code) { return areaList().find(a => a.code === code)?.subareas || []; }
  function ensureArea(code, name) {
    if (!code) return;
    if (!areaList().some(a => a.code === code)) db.areas.push({ code, name: name || code, subareas: [] });
  }
  function ensureSub(code, sub) {
    if (!code || !sub) return;
    ensureArea(code);
    const a = areaList().find(x => x.code === code);
    if (!a.subareas.includes(sub)) { a.subareas.push(sub); a.subareas.sort((x, y) => x.localeCompare(y)); }
  }
  function syncAreas() {
    db.assets.forEach(a => { ensureArea(a.areaGroup); if (a.zone) ensureSub(a.areaGroup, a.zone); });
  }

  function areaSubPickerHtml(p, area, sub) {
    const areas = areaList();
    return `<div class="form-field"><label>Area</label>
        <select id="${p}Area">${areas.map(a => `<option value="${esc(a.code)}" ${a.code === area ? 'selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`).join('')}<option value="__new">＋ Nouvelle area…</option></select>
        <div id="${p}NewAreaBox" style="display:none;margin-top:6px"><input id="${p}NewAreaCode" placeholder="Code (ex: PKG)" style="margin-bottom:4px"><input id="${p}NewAreaName" placeholder="Nom (ex: Packaging)"></div>
      </div>
      <div class="form-field"><label>Sous-zone</label>
        <select id="${p}Sub"></select>
        <div id="${p}NewSubBox" style="display:none;margin-top:6px"><input id="${p}NewSubName" placeholder="Nom de la nouvelle sous-zone"></div>
      </div>`;
  }
  function wireAreaSubPicker(p, initialSub) {
    const A = $('#' + p + 'Area'), Sb = $('#' + p + 'Sub');
    if (!A || !Sb) return;
    const refresh = cur => {
      const isNewA = A.value === '__new';
      $('#' + p + 'NewAreaBox').style.display = isNewA ? '' : 'none';
      const subs = isNewA ? [] : subsOf(A.value);
      const list = (cur && !subs.includes(cur) && cur !== '__new' && !isNewA) ? [...subs, cur] : subs;
      Sb.innerHTML = '<option value="">— Aucune —</option>' + list.map(z => `<option value="${esc(z)}">${esc(z)}</option>`).join('') + '<option value="__new">＋ Nouvelle sous-zone…</option>';
      Sb.value = isNewA ? '__new' : (list.includes(cur) || cur === '__new' ? cur : '');
      $('#' + p + 'NewSubBox').style.display = Sb.value === '__new' ? '' : 'none';
    };
    A.onchange = () => refresh('');
    Sb.onchange = () => { $('#' + p + 'NewSubBox').style.display = Sb.value === '__new' ? '' : 'none'; };
    refresh(initialSub || '');
  }
  function readAreaSub(p) {
    let code = $('#' + p + 'Area').value, name = '';
    if (code === '__new') {
      code = $('#' + p + 'NewAreaCode').value.trim().toUpperCase().replace(/\s+/g, '_');
      name = $('#' + p + 'NewAreaName').value.trim() || code;
      if (!code) { alert('Code de la nouvelle area obligatoire'); return null; }
    }
    let sub = $('#' + p + 'Sub').value;
    if (sub === '__new') {
      sub = $('#' + p + 'NewSubName').value.trim();
      if (!sub) { alert('Nom de la nouvelle sous-zone obligatoire'); return null; }
    }
    return { code, name, sub };
  }
  function applyAreaSub(r) { ensureArea(r.code, r.name); if (r.sub) ensureSub(r.code, r.sub); }

  function setAssetPlace(a, code, sub) {
    a.areaGroup = code; a.area = code; a.zone = sub || '';
    a.areaLabel = `${code} · ${areaName(code)}`;
  }

  // --- opérations de propagation (toutes les affectations suivent) ---
  function renameAreaCode(oldC, newC) {
    if (oldC === newC) return;
    const ar = areaList().find(a => a.code === oldC);
    const ex = areaList().find(a => a.code === newC);
    if (ex) { ex.subareas = [...new Set([...ex.subareas, ...ar.subareas])].sort(); db.areas = db.areas.filter(a => a.code !== oldC); }
    else ar.code = newC;
    db.assets.forEach(a => { if (a.areaGroup === oldC) { a.areaGroup = newC; a.area = newC; a.areaLabel = `${newC} · ${areaName(newC)}`; } });
    [db.weeklyMatrix, db.pmTasks, db.dailyNormal, db.shiftRoutine, db.areaRegister, db.staff].forEach(arr => (arr || []).forEach(x => { if (x.area === oldC) x.area = newC; }));
    if (assetTreeFilter.area === oldC) assetTreeFilter.area = newC;
  }
  function renameAreaName(code, name) {
    areaList().find(a => a.code === code).name = name;
    db.assets.forEach(a => { if (a.areaGroup === code) a.areaLabel = `${code} · ${name}`; });
  }
  // déplace toute une sous-zone (équipements, blocs weekly, tâches, registre) vers (toArea, toSub)
  function moveSub(fromArea, fromSub, toArea, toSub) {
    ensureArea(toArea);
    if (toSub) ensureSub(toArea, toSub);
    db.assets.forEach(a => { if (a.areaGroup === fromArea && (a.zone || '') === fromSub) setAssetPlace(a, toArea, toSub); });
    db.weeklyMatrix.forEach(b => { if ((b.zones || []).includes(fromSub)) b.zones = [...new Set(b.zones.map(z => z === fromSub ? (toSub || z) : z))].filter(Boolean); });
    db.pmTasks.forEach(pm => { if (pm.zone === fromSub && (pm.area === fromArea || !pm.area)) { pm.zone = toSub; pm.area = toArea; } });
    db.areaRegister.forEach(r => { if (r.subarea === fromSub && r.area === fromArea) { r.subarea = toSub || r.subarea; r.area = toArea; } });
    if (!(fromArea === toArea && fromSub === toSub)) {
      const ar = areaList().find(a => a.code === fromArea);
      if (ar) ar.subareas = ar.subareas.filter(z => z !== fromSub);
    }
    if (assetTreeFilter.zone === fromSub && assetTreeFilter.area === fromArea) assetTreeFilter = { area: toArea, zone: toSub };
  }
  function countIn(area, sub) {
    return db.assets.filter(a => a.areaGroup === area && (sub === undefined || (a.zone || '') === sub)).length;
  }

  function openAreasManager() {
    syncAreas();
    const body = areaList().map(ar => `<div class="card" style="margin-bottom:10px;padding:12px">
      <div class="section-head" style="margin-bottom:8px">
        <h2 style="font-size:15px">${esc(ar.code)} · ${esc(ar.name)} <span class="small muted">(${countIn(ar.code)} équip.)</span></h2>
        <div class="actions">
          <button class="btn btn-xs btn-outline" data-ar-edit="${esc(ar.code)}">✎ Renommer</button>
          <button class="btn btn-xs btn-outline" data-ar-addsub="${esc(ar.code)}">＋ Sous-zone</button>
          <button class="btn btn-xs btn-danger" data-ar-del="${esc(ar.code)}">Supprimer</button>
        </div>
      </div>
      <div class="mini-list">
        ${ar.subareas.map(z => `<div class="mini-row"><strong>${esc(z)}</strong><span class="small muted">${countIn(ar.code, z)} équip.</span>
          <span style="margin-left:auto">
            <button class="btn btn-xs btn-outline" data-sub-ren="${esc(ar.code)}::${esc(z)}">✎ Renommer</button>
            <button class="btn btn-xs btn-outline" data-sub-mv="${esc(ar.code)}::${esc(z)}">⇄ Déplacer / Fusionner</button>
            <button class="btn btn-xs btn-danger" data-sub-del="${esc(ar.code)}::${esc(z)}">✕</button></span></div>`).join('') || '<div class="small muted">Aucune sous-zone</div>'}
      </div></div>`).join('');
    modal('Areas & Sous-zones — gestion et affectations', `
      <p class="small muted">Toute modification (renommage, déplacement, fusion, suppression) est propagée aux équipements, blocs du Plan Weekly, tâches périodiques et registre des zones.</p>
      <div style="margin-bottom:10px"><button class="btn btn-sm btn-primary" id="arAdd">＋ Nouvelle area</button></div>
      ${body}`, null, 'Fermer', true);
    $('#arAdd').onclick = () => {
      const code = (prompt('Code de la nouvelle area (ex: PKG) :') || '').trim().toUpperCase().replace(/\s+/g, '_');
      if (!code) return;
      if (areaList().some(a => a.code === code)) { alert('Ce code existe déjà'); return; }
      const name = prompt('Nom de l’area :', code) || code;
      db.areas.push({ code, name, subareas: [] });
      audit('Area créée', code); save(); render(); openAreasManager();
    };
    $$('[data-ar-edit]').forEach(b => b.onclick = () => {
      const c = b.dataset.arEdit;
      const nn = prompt('Nom de l’area :', areaName(c)); if (nn === null) return;
      const nc = (prompt('Code de l’area (modifier propage à tous les équipements) :', c) || c).trim().toUpperCase().replace(/\s+/g, '_');
      renameAreaName(c, nn.trim() || areaName(c));
      if (nc && nc !== c) renameAreaCode(c, nc);
      audit('Area modifiée', `${c} → ${nc}`); save(); render(); openAreasManager();
    });
    $$('[data-ar-addsub]').forEach(b => b.onclick = () => {
      const z = (prompt('Nom de la nouvelle sous-zone :') || '').trim(); if (!z) return;
      ensureSub(b.dataset.arAddsub, z); audit('Sous-zone créée', `${b.dataset.arAddsub} / ${z}`); save(); render(); openAreasManager();
    });
    $$('[data-ar-del]').forEach(b => b.onclick = () => {
      const c = b.dataset.arDel; const n = countIn(c);
      const others = areaList().filter(a => a.code !== c);
      if (!others.length) { alert('Impossible : au moins une area doit exister.'); return; }
      if (!n && !confirm(`Supprimer l’area ${c} (vide) ?`)) return;
      const finish = (toArea) => {
        const ar = areaList().find(a => a.code === c);
        ar.subareas.slice().forEach(z => moveSub(c, z, toArea, z));
        db.assets.forEach(a => { if (a.areaGroup === c) setAssetPlace(a, toArea, a.zone); });
        db.areas = db.areas.filter(a => a.code !== c);
        [db.weeklyMatrix, db.pmTasks, db.dailyNormal, db.shiftRoutine, db.areaRegister, db.staff].forEach(arr => (arr || []).forEach(x => { if (x.area === c) x.area = toArea; }));
        audit('Area supprimée', `${c} → ${toArea}`); save(); render(); setTimeout(openAreasManager, 0);
      };
      if (!n) return finish(others[0].code);
      modal(`Supprimer l’area ${esc(c)} — réaffecter ${n} équipement(s)`, `<p class="small muted">Les équipements et sous-zones de cette area seront déplacés vers l’area choisie.</p>
        <div class="form-field"><label>Area de destination</label><select id="delTo">${others.map(a => `<option value="${esc(a.code)}">${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select></div>`,
        () => { finish($('#delTo').value); return true; }, 'Supprimer et réaffecter');
    });
    const moveDialog = (title, fromArea, fromSub, deleting) => {
      const n = countIn(fromArea, fromSub);
      modal(title, `<p class="small muted">${n} équipement(s) concerné(s). Choisissez la destination (une sous-zone existante = fusion).</p>
        <div class="form-grid">${areaSubPickerHtml('mv', fromArea, '')}</div>`, () => {
        const r = readAreaSub('mv'); if (!r) return false;
        if (!r.sub) { alert('Choisissez une sous-zone de destination'); return false; }
        if (r.code === fromArea && r.sub === fromSub) { alert('Destination identique à la source'); return false; }
        applyAreaSub(r); moveSub(fromArea, fromSub, r.code, r.sub);
        audit(deleting ? 'Sous-zone supprimée (réaffectée)' : 'Sous-zone déplacée', `${fromArea}/${fromSub} → ${r.code}/${r.sub}`);
        save(); render(); setTimeout(openAreasManager, 0); return true;
      }, deleting ? 'Supprimer et réaffecter' : 'Déplacer');
      wireAreaSubPicker('mv', '');
    };
    $$('[data-sub-ren]').forEach(b => b.onclick = () => {
      const [ar, z] = b.dataset.subRen.split('::');
      const nz = (prompt('Nouveau nom de la sous-zone :', z) || '').trim(); if (!nz || nz === z) return;
      ensureSub(ar, nz); moveSub(ar, z, ar, nz); audit('Sous-zone renommée', `${ar}: ${z} → ${nz}`); save(); render(); openAreasManager();
    });
    $$('[data-sub-mv]').forEach(b => b.onclick = () => { const [ar, z] = b.dataset.subMv.split('::'); moveDialog(`Déplacer / fusionner ${ar} / ${z}`, ar, z, false); });
    $$('[data-sub-del]').forEach(b => b.onclick = () => {
      const [ar, z] = b.dataset.subDel.split('::');
      if (!countIn(ar, z)) {
        if (!confirm(`Supprimer la sous-zone vide « ${z} » ?`)) return;
        moveSub(ar, z, ar, z); const a = areaList().find(x => x.code === ar); a.subareas = a.subareas.filter(s => s !== z);
        audit('Sous-zone supprimée', `${ar}/${z}`); save(); render(); openAreasManager(); return;
      }
      moveDialog(`Supprimer ${ar} / ${z} — réaffecter les équipements`, ar, z, true);
    });
  }

  function openBulkAssign() {
    if (!assetSel.size) { toast('Cochez d’abord des équipements dans la liste'); return; }
    modal(`Affecter ${assetSel.size} équipement(s) à une area / sous-zone`, `<div class="form-grid">${areaSubPickerHtml('bk', assetTreeFilter.area || areaList()[0].code, '')}</div>`, () => {
      const r = readAreaSub('bk'); if (!r) return false;
      applyAreaSub(r);
      db.assets.forEach(a => { if (assetSel.has(a.id)) setAssetPlace(a, r.code, r.sub); });
      audit('Affectation en masse', `${assetSel.size} équipements → ${r.code}/${r.sub || '—'}`);
      assetSel = new Set(); save(); render(); toast('Affectation enregistrée'); return true;
    }, 'Affecter');
    wireAreaSubPicker('bk', '');
  }


  function openPrintSettings() {
    const st = db.settings; const r = st.responsibles || DEFAULT_RESPONSIBLES;
    modal('Document imprimable — usine & responsables', `<div class="form-grid">
      <div class="form-field full"><label>Nom de l’usine / site</label><input id="psFactory" value="${esc(st.factory || 'TSP3')}"></div>
      <div class="form-field"><label>Responsable 1 — nom</label><input id="psN1" value="${esc(r[0]?.name || '')}"></div>
      <div class="form-field"><label>Fonction</label><input id="psR1" value="${esc(r[0]?.role || '')}"></div>
      <div class="form-field"><label>Responsable 2 — nom</label><input id="psN2" value="${esc(r[1]?.name || '')}"></div>
      <div class="form-field"><label>Fonction</label><input id="psR2" value="${esc(r[1]?.role || '')}"></div>
    </div><p class="small muted">Le logo se charge depuis l’onglet « Plan hebdomadaire imprimable ».</p>`, () => {
      st.factory = $('#psFactory').value.trim() || 'TSP3';
      st.responsibles = [{ name: $('#psN1').value.trim(), role: $('#psR1').value.trim() }, { name: $('#psN2').value.trim(), role: $('#psR2').value.trim() }].filter(x => x.name);
      audit('Document imprimable modifié', st.factory); save(); render();
    });
  }
  function openRotationForm() {
    const r = db.shiftRotation;
    modal('Rotation des équipes de shift (4 équipes / 3 postes)', `<div class="form-grid">
      <div class="form-field"><label>Date de départ du cycle</label><input id="rtAnchor" type="date" value="${esc(r.anchor)}"></div>
      <div class="form-field"><label>Cycle (S1, S2, S3, R = repos)</label><input id="rtPattern" value="${esc(r.pattern.join(','))}"></div>
      ${S.SHIFT_TEAMS.map(x => `<div class="form-field"><label>Décalage ${esc(crewName(x))} (jours)</label><input id="rtOff${x}" type="number" min="0" value="${r.offsets[x] || 0}"></div>`).join('')}
      ${S.SHIFT_TEAMS.map(x => `<div class="form-field"><label>Nom affiché de l’équipe ${x}</label><input id="rtName${x}" value="${esc(crewName(x))}"></div>`).join('')}
    </div><p class="small muted">Par défaut : 2 jours S1, 2 jours S2, 2 jours S3, 2 jours de repos ; équipes décalées de 2 jours (A=0, B=2, C=4, D=6). Le décalage indique à quel jour du cycle l’équipe se trouve à la date de départ.</p>`, () => {
      const pat = $('#rtPattern').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
      if (!pat.length || pat.some(x => !['S1', 'S2', 'S3', 'R'].includes(x))) { alert('Cycle invalide : utilisez S1, S2, S3 et R séparés par des virgules.'); return false; }
      if (!$('#rtAnchor').value) { alert('Date de départ obligatoire'); return false; }
      db.settings.crewNames = Object.fromEntries(S.SHIFT_TEAMS.map(x => [x, $('#rtName' + x).value.trim() || S.DEFAULT_CREW_NAMES[x]]));
      db.shiftRotation = { anchor: $('#rtAnchor').value, pattern: pat, offsets: Object.fromEntries(S.SHIFT_TEAMS.map(x => [x, +$('#rtOff' + x).value || 0])) };
      audit('Rotation shifts modifiée', pat.join(',')); save(); render();
    });
  }


  // ==================== SAISIE RAPIDE / AFFECTATION ====================

  function openQuickAdd(pre = {}) {
    const todayIdx = Math.max(0, Math.min(6, daysBetween(weekStartStr(), todayStr())));
    const area0 = pre.area || assetTreeFilter.area || areaList()[0].code;
    const days0 = pre.day !== undefined ? [pre.day] : [todayIdx];
    modal('Ajout rapide — plusieurs jours / zones en une fois', `<div class="form-grid">
      <div class="form-field"><label>Area</label><select id="qaArea">${areaList().map(a => `<option value="${esc(a.code)}" ${a.code === area0 ? 'selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Nature</label><select id="qaType">${S.PLAN_TYPES.map(x => `<option>${x}</option>`).join('')}</select></div>
      <div class="form-field full"><label>Sous-zones (les équipements sont repris automatiquement)</label><div id="qaSubs" class="tech-picker"></div></div>
      <div class="form-field"><label>Poste</label><select id="qaSlot">${S.SLOTS.map(s => `<option value="${s.id}" ${(pre.slot || 'NORMAL') === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Durée (h)</label><input id="qaHrs" type="number" step="0.25" min="0.25" value="1.5"></div>
      <div class="form-field full"><label>Jours</label><div id="qaDays" class="tech-picker">${S.DAYS.map(d => `<label class="tp-item"><input type="checkbox" value="${d.idx}" ${days0.includes(d.idx) ? 'checked' : ''}> ${d.fr}</label>`).join('')}</div></div>
      <div class="form-field full"><label>Titre (facultatif — généré à partir des sous-zones)</label><input id="qaTitle"></div>
      <div class="form-field"><label>Portée</label><select id="qaScope"><option value="">Tâche fixe (chaque semaine)</option><option value="1">Ponctuelle (semaine du ${fmt(weekStartStr())})</option></select></div>
      <div class="form-field"><label>LOTO requis</label><select id="qaLoto"><option value="false">Non</option><option value="true">Oui</option></select></div>
      <div class="form-field full"><label>Techniciens (facultatif — sinon « Affecter auto »)</label>${techPickerHtml('qaTechs', [], null)}</div>
    </div>`, () => {
      if (!guardLock()) return false;
      pushUndo('Ajout rapide');
      const area = $('#qaArea').value;
      const subs = [...document.querySelectorAll('#qaSubs input:checked')].map(i => i.value);
      const days = [...document.querySelectorAll('#qaDays input:checked')].map(i => +i.value);
      if (!days.length) { alert('Choisissez au moins un jour'); return false; }
      const title = $('#qaTitle').value.trim() || (subs.length ? subs.join(' + ') : areaName(area));
      const names = readTechPicker('qaTechs');
      const ws = weekStartStr();
      days.forEach(dy => {
        const b = S.normalizeBlock({ id: uid('BLK'), day: dy, slot: $('#qaSlot').value, type: $('#qaType').value, kind: 'zone', area, title, zones: subs, tagPattern: '', scopes: [], trade: 'Électricité & Instrumentation', team: db.teams[0], hours: +$('#qaHrs').value || 1, periodicity: $('#qaScope').value ? 'Ponctuelle' : 'Hebdomadaire', loto: $('#qaLoto').value === 'true', active: true, notes: '', weekOf: $('#qaScope').value ? ws : '' });
        if (names.length) setBlockTechs(b, names);
        db.weeklyMatrix.push(b);
      });
      audit('Ajout rapide', `${title} × ${days.length} jour(s)`); save(); render(); toast(`${days.length} tâche(s) ajoutée(s)`); return true;
    }, 'Ajouter');
    const paint = () => {
      const a = $('#qaArea').value;
      $('#qaSubs').innerHTML = subsOf(a).map(z => `<label class="tp-item"><input type="checkbox" value="${esc(z)}"> ${esc(z)} <span class="small muted">(${countIn(a, z)})</span></label>`).join('') || '<span class="small muted">Aucune sous-zone</span>';
    };
    $('#qaArea').onchange = paint; paint();
  }
  // Duplication d'un ou plusieurs blocs vers plusieurs jours ET plusieurs postes en une action
  function openDuplicate(arg) {
    const blks = Array.isArray(arg) ? arg : [arg];
    modal(`Dupliquer ${blks.length > 1 ? blks.length + ' blocs' : '« ' + esc(blks[0].title) + ' »'}`, `<div class="form-grid">
      <div class="form-field full"><label>Vers les jours</label><div id="dpDays" class="tech-picker">${S.DAYS.map(d => `<label class="tp-item"><input type="checkbox" value="${d.idx}"> ${d.fr}</label>`).join('')}</div></div>
      <div class="form-field full"><label>Vers les postes</label><div id="dpSlots" class="tech-picker">${S.SLOTS.map(s => `<label class="tp-item"><input type="checkbox" value="${s.id}" ${(blks[0].slot || 'NORMAL') === s.id ? 'checked' : ''}> ${esc(s.label)}</label>`).join('')}</div></div>
      <div class="form-field"><label>Techniciens</label><select id="dpTech"><option value="keep">Conserver ceux de la tâche</option><option value="none">Aucun (à affecter)</option></select></div>
    </div>`, () => {
      if (!guardLock()) return false;
      const days = [...document.querySelectorAll('#dpDays input:checked')].map(i => +i.value);
      const slots = [...document.querySelectorAll('#dpSlots input:checked')].map(i => i.value);
      if (!days.length || !slots.length) { alert('Choisissez au moins un jour et un poste'); return false; }
      pushUndo('Duplication');
      let n = 0;
      blks.forEach(blk => {
        const names = $('#dpTech').value === 'keep' ? [...blockTechs(blk)] : [];
        days.forEach(dy => slots.forEach(sl => {
          if (dy === blk.day && sl === (blk.slot || 'NORMAL')) return;
          const c = structuredClone(blk); c.id = uid('BLK'); c.day = dy; c.slot = sl; c.techs = []; c.weekTechs = {};
          setBlockTechs(c, names); db.weeklyMatrix.push(c); n++;
        }));
      });
      audit('Duplication', `${n} bloc(s) créé(s)`); selBlocks.clear(); save(); render(); toast(`${n} bloc(s) créé(s)`); return true;
    }, 'Dupliquer');
  }
    function openTechsEdit(blk) {
    const ds = addDays(weekStartStr(), blk.day);
    modal(`Techniciens — ${esc(blk.title)}`, `<p class="small muted">${S.DAYS[blk.day].fr} ${fmt(ds)} · ${esc(slotById(blk.slot || 'NORMAL').label)}. Vous pouvez mélanger des techniciens du jour et d’un poste. ● = de service sur ce poste ce jour.${blk.weekOf ? '' : ' Valable pour la semaine affichée.'}</p>${techPickerHtml('teTechs', blockTechs(blk), ds, blk.slot || 'NORMAL')}`, () => {
      if (!guardLock()) return false;
      pushUndo('Changement de techniciens');
      setBlockTechs(blk, readTechPicker('teTechs'));
      audit('Techniciens modifiés', blk.title); save(); render(); return true;
    });
  }
  function autoAssignWeek() {
    if (!guardLock()) return;
    pushUndo('Affectation automatique');
    const start = weekStartStr();
    const load = {};
    weekBlocks().filter(b => b.active).forEach(b => blockTechs(b).forEach(n => { const k = n + '|' + b.day; load[k] = (load[k] || 0) + (+b.hours || 0); }));
    let n = 0, skipped = 0;
    weekBlocks().filter(b => b.active && !blockTechs(b).length).sort((a, b) => (+b.hours || 0) - (+a.hours || 0)).forEach(b => {
      const duty = slotTechs(b.slot || 'NORMAL', addDays(start, b.day));
      if (!duty.length) { skipped++; return; }
      duty.sort((x, y) => (load[x + '|' + b.day] || 0) - (load[y + '|' + b.day] || 0));
      setBlockTechs(b, [duty[0]]);
      load[duty[0] + '|' + b.day] = (load[duty[0] + '|' + b.day] || 0) + (+b.hours || 0);
      n++;
    });
    audit('Affectation automatique', `${n} tâche(s)`); save(); render();
    toast(`${n} tâche(s) affectée(s) au technicien de service le moins chargé${skipped ? ` · ${skipped} sans technicien de service` : ''}`);
  }


  // ==================== RESPONSABLES / VALIDEURS ====================
  // Édition de db.settings.responsibles (visas, champs de validation) — jamais proposés comme exécutants.
  function openRespForm(i) {
    const r = i >= 0 ? db.settings.responsibles[i] : { name: '', role: 'Responsable maintenance' };
    modal(i >= 0 ? 'Modifier le responsable' : 'Ajouter un responsable / valideur', `<div class="form-grid">
      <div class="form-field"><label>Nom</label><input id="rpName" value="${esc(r.name)}"></div>
      <div class="form-field"><label>Fonction</label><input id="rpRole" value="${esc(r.role)}"></div></div>`, () => {
      const name = $('#rpName').value.trim(); if (!name) { alert('Nom obligatoire'); return false; }
      db.settings.responsibles = db.settings.responsibles || [];
      const obj = { name, role: $('#rpRole').value.trim() };
      if (i >= 0) db.settings.responsibles[i] = obj; else db.settings.responsibles.push(obj);
      db.staff.forEach(s => { if (!s.executorOverride) s.isExecutor = !isRespPerson(s, db.settings.responsibles); });
      audit(i >= 0 ? 'Responsable modifié' : 'Responsable ajouté', name); save(); render(); return true;
    });
  }

  // ==================== EXPORT / IMPORT GLOBAL ====================

  // Export complet de la base (fonctionne depuis la mémoire, même si localStorage est plein)
  function exportAll() {
    const now = new Date(); const p = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}`;
    audit('Export complet de la base', `gmao_tsp3_export_${stamp}.json`);
    save();
    const json = JSON.stringify({ ...db, _export: { at: now.toISOString(), app: 'GMAO TSP3', version: db.version } }, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `gmao_tsp3_export_${stamp}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Base exportée (${(blob.size / 1024 / 1024).toFixed(2)} Mo)`);
  }
  // Import complet : validation, résumé, confirmation, remplacement intégral (pas de fusion)
  function openImportDialog() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files?.[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        let parsed;
        try { parsed = JSON.parse(r.result); } catch { toast('Erreur : fichier JSON illisible'); return; }
        const missing = ['assets', 'workorders', 'settings', 'version'].filter(k => parsed?.[k] === undefined || parsed?.[k] === null);
        if (missing.length || !Array.isArray(parsed.assets) || !Array.isArray(parsed.workorders) || typeof parsed.settings !== 'object') {
          toast('Erreur : structure invalide (clés manquantes : ' + (missing.join(', ') || 'types incorrects') + ')'); return;
        }
        const at = parsed._export?.at ? new Date(parsed._export.at).toLocaleString('fr-FR') : new Date(f.lastModified).toLocaleString('fr-FR') + ' (date du fichier)';
        modal('⚠️ Importer une sauvegarde JSON', `<p><strong>Cette action écrasera TOUTES les données actuelles.</strong> Continuer ?</p>
          <div class="table-wrap"><table class="data-table"><tbody>
            <tr><td>Fichier</td><td>${esc(f.name)} (${(f.size / 1024 / 1024).toFixed(2)} Mo)</td></tr>
            <tr><td>Date d’export</td><td>${esc(at)}</td></tr>
            <tr><td>Version des données</td><td>${esc(parsed.version)}</td></tr>
            <tr><td>Actifs</td><td>${parsed.assets.length}</td></tr>
            <tr><td>Ordres de travail</td><td>${parsed.workorders.length}</td></tr>
            <tr><td>Blocs weekly / PM</td><td>${(parsed.weeklyMatrix || []).length} / ${(parsed.pmTasks || []).length}</td></tr>
            <tr><td>Techniciens / exécutants</td><td>${(parsed.staff || []).length}</td></tr>
          </tbody></table></div>`, () => {
          delete parsed._export;
          migrate(parsed, true);
          db = parsed; undoStack = []; redoStack = []; matchCache.clear();
          audit('Import de sauvegarde JSON', f.name);
          const ok = save(); render();
          toast(ok === false ? 'Importée en mémoire seulement (stockage plein) — exportez la base' : 'Sauvegarde importée avec succès');
          return true;
        }, 'Écraser et importer');
      };
      r.readAsText(f);
    };
    inp.click();
  }
  // Intègre (sans écraser) les techniciens / tâches embarqués dans l'application
  function mergeEmbeddedData() {
    const src = window.GMAO_USER_DB; if (!src) { toast('Aucune donnée intégrée'); return; }
    let ns = 0, nb = 0, np = 0;
    src.staff.forEach(s => { if (!db.staff.some(x => x.name === s.name)) { db.staff.push(structuredClone(s)); ns++; } });
    src.teams.forEach(x => { if (!db.teams.includes(x)) db.teams.push(x); });
    src.weeklyMatrix.forEach(b => { if (!db.weeklyMatrix.some(x => x.id === b.id)) { db.weeklyMatrix.push(S.normalizeBlock(structuredClone(b))); nb++; } });
    src.pmTasks.forEach(p => { if (!db.pmTasks.some(x => x.id === p.id)) { db.pmTasks.push(structuredClone(p)); np++; } });
    if (!(db.settings.responsibles || []).length) db.settings.responsibles = structuredClone(src.settings.responsibles);
    migrate(db, true);
    audit('Intégration données embarquées', `${ns} techniciens, ${nb} blocs, ${np} PM`); save(); render();
    toast(`${ns} technicien(s), ${nb} bloc(s) weekly, ${np} tâche(s) PM ajoutés`);
  }


  // ==================== SOURCES, CONFLITS, UNDO, SÉLECTION ====================

  let saveRevMemo = null;
  const SRC_LABEL = { W: 'Weekly', P: 'PM', RN: 'Routine-N', RP: 'Routine-P', O: 'OT', Z: 'Registre', C: 'Correctif manuel' };
  // Source d'un bloc : W weekly · P PM · R routine · C correctif manuel
  function blockSource(b) { return b.pmId ? 'P' : b.type === 'Correctif' ? 'C' : b.type === 'Routine' ? 'RN' : 'W'; }
  function srcBadge(code) { return `<span class="src src-${code}" title="${esc(SRC_LABEL[code] || code)}">${code === 'RN' || code === 'RP' ? 'R' : code}</span>`; }

  function parseExpiry(x) { const s = String(x || ''); return /^\d{4}$/.test(s) ? s + '-12-31' : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '9999-12-31'; }
  function personCap(name, day) { const s = db.staff.find(x => x.name === name); return !s || (s.shiftGroup || 'Normal') !== 'Normal' ? 8 : S.NORMAL_HOURS[day]; }
  // Détection de conflits : même technicien même jour+poste, LOTO sans permis, habilitation expirée, jour de repos, surcharge
  function detectConflicts() {
    const ws = weekStartStr(), we = addDays(ws, 6);
    if (saveRevMemo && saveRevMemo.ws === ws && saveRevMemo.rev === saveRev) return saveRevMemo.v;
    const byRow = new Map(), list = [];
    const ign = db.settings.ignoreConf || {};
    if (db.settings.hideConflicts) { const v0 = { byRow, list }; saveRevMemo = { ws, rev: saveRev, v: v0 }; return v0; }
    const add = (key, msg, kind) => { if (ign[kind]) return; if (!byRow.has(key)) byRow.set(key, []); if (!byRow.get(key).includes(msg)) { byRow.get(key).push(msg); list.push({ key, kind, msg }); } };
    const items = [];
    const open = w => !/Annul|Clôtur|Termin|Closed|Completed/i.test(w.status || '');
    weekBlocks().filter(b => b.active).forEach(b => {
      const date = addDays(ws, b.day);
      const el = /[ée]lectr/i.test(`${b.trade} ${(b.scopes || []).join(' ')} ${b.title}`);
      blockTechs(b).forEach(n => items.push({ key: 'W:' + b.id, name: n, day: b.day, slot: b.slot || 'NORMAL', hours: +b.hours || 0, title: b.title, date, el }));
      if (b.loto) {
        const tags = new Set(matchBlockAssets(b).map(a => a.tag));
        const ok = db.workorders.some(w => w.blockId === b.id && w.planned === date && w.lotoValidated && w.permitValidated) || db.lotoLogs.some(l => l.status === 'Consigné' && tags.has(l.tag));
        if (!ok) add('W:' + b.id, 'LOTO sans permis validé', 'loto');
      }
    });
    db.workorders.filter(w => w.planned >= ws && w.planned <= we && open(w)).forEach(w => {
      const day = daysBetween(ws, w.planned);
      if (w.loto && !(w.lotoValidated && w.permitValidated)) add('O:' + w.id, 'LOTO sans permis validé', 'loto');
      if (w.blockId) return; // déjà représenté par son bloc
      (w.tech || '').split(',').map(x => x.trim()).filter(Boolean).forEach(n => items.push({ key: 'O:' + w.id, name: n, day, slot: slotIdOfLabel(w.shift), hours: +w.duration || 0, title: w.title, date: w.planned, el: /[ée]lectr/i.test(w.trade || '') }));
    });
    const grp = {};
    items.forEach(i => { (grp[`${i.name}|${i.day}|${i.slot}`] = grp[`${i.name}|${i.day}|${i.slot}`] || []).push(i); });
    Object.values(grp).forEach(g => { const keys = [...new Set(g.map(x => x.key))]; if (keys.length > 1) g.forEach(x => add(x.key, `${x.name} affecté à ${keys.length} tâches le même jour / poste`, 'double')); });
    const tot = {};
    items.forEach(i => { const k = i.name + '|' + i.day; (tot[k] = tot[k] || { name: i.name, day: i.day, h: 0, keys: new Set() }); tot[k].h += i.hours; tot[k].keys.add(i.key); });
    Object.values(tot).forEach(o => { const cap = personCap(o.name, o.day); if (cap > 0 && o.h > cap) o.keys.forEach(k => add(k, `Surcharge ${o.name} : ${o.h} h > ${cap} h`, 'overload')); });
    items.forEach(i => {
      const s = db.staff.find(x => x.name === i.name); if (!s) return;
      const g = s.shiftGroup || 'Normal';
      if ((g === 'Normal' && i.day === 6) || (g !== 'Normal' && rotationTeams('R', i.date).includes(g))) add(i.key, `${i.name} en repos ce jour`, 'rest');
      if (i.el) {
        const certs = (s.certs || []).filter(c => /[ée]lec|habilit/i.test(c.name));
        if (certs.length && certs.every(c => parseExpiry(c.expiry) < i.date)) add(i.key, `Habilitation expirée : ${i.name}`, 'cert');
      }
    });
    const v = { byRow, list };
    saveRevMemo = { ws, rev: saveRev, v };
    return v;
  }

  // Historique annuler / rétablir (20 dernières actions sur le plan)
  function pushUndo(label) { undoStack.push({ label, snap: JSON.stringify(db.weeklyMatrix) }); if (undoStack.length > 20) undoStack.shift(); redoStack = []; }
  function doUndo() {
    const e = undoStack.pop(); if (!e) { toast('Rien à annuler'); return; }
    redoStack.push({ label: e.label, snap: JSON.stringify(db.weeklyMatrix) });
    db.weeklyMatrix = JSON.parse(e.snap); selBlocks.clear(); audit('Annulation', e.label); save(); render(); toast('↶ Annulé : ' + e.label);
  }
  function doRedo() {
    const e = redoStack.pop(); if (!e) { toast('Rien à rétablir'); return; }
    undoStack.push({ label: e.label, snap: JSON.stringify(db.weeklyMatrix) });
    db.weeklyMatrix = JSON.parse(e.snap); selBlocks.clear(); audit('Rétablissement', e.label); save(); render(); toast('↷ Rétabli : ' + e.label);
  }

  // Sélection multiple (Ctrl+clic) et actions groupées
  function selBarHtml() {
    return `<strong>${selBlocks.size} bloc(s) sélectionné(s)</strong>
      <button class="btn btn-xs btn-outline" data-sel-act="move">Déplacer…</button>
      <button class="btn btn-xs btn-outline" data-sel-act="dup">⧉ Dupliquer…</button>
      <button class="btn btn-xs btn-outline" data-sel-act="tech">👤 Affecter technicien…</button>
      <button class="btn btn-xs btn-danger" data-sel-act="del">🗑 Supprimer</button>
      <button class="btn btn-xs btn-outline" data-sel-act="clear">Désélectionner</button>`;
  }
  function updateSelBar() {
    const bar = $('#selBar'); if (!bar) return;
    bar.style.display = selBlocks.size ? 'flex' : 'none';
    bar.innerHTML = selBarHtml();
    bindSelBar();
  }
  function bindSelBar() {
    $$('[data-sel-act]').forEach(b => b.onclick = () => {
      const blks = db.weeklyMatrix.filter(x => selBlocks.has(x.id));
      const act = b.dataset.selAct;
      if (act === 'clear') { selBlocks.clear(); render(); return; }
      if (!blks.length) return;
      if (act === 'dup') { openDuplicate(blks); return; }
      if (act === 'del') {
        if (!guardLock() || !confirm(`Supprimer ${blks.length} bloc(s) ?`)) return;
        pushUndo('Suppression groupée'); db.weeklyMatrix = db.weeklyMatrix.filter(x => !selBlocks.has(x.id));
        audit('Blocs supprimés', String(blks.length)); selBlocks.clear(); save(); render(); return;
      }
      if (act === 'move') {
        modal(`Déplacer ${blks.length} bloc(s)`, `<div class="form-grid"><div class="form-field"><label>Jour</label><select id="mvDay">${S.DAYS.map(d => `<option value="${d.idx}">${d.fr}</option>`).join('')}</select></div>
          <div class="form-field"><label>Poste</label><select id="mvSlot"><option value="">— Conserver —</option>${S.SLOTS.map(s => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}</select></div></div>`, () => {
          if (!guardLock()) return false;
          pushUndo('Déplacement groupé');
          blks.forEach(x => { x.day = +$('#mvDay').value; if ($('#mvSlot').value) x.slot = $('#mvSlot').value; });
          audit('Déplacement groupé', String(blks.length)); selBlocks.clear(); save(); render(); return true;
        }, 'Déplacer');
        return;
      }
      if (act === 'tech') {
        modal(`Affecter un technicien à ${blks.length} bloc(s)`, `<p class="small muted">Remplace les techniciens des blocs sélectionnés (semaine affichée).</p>${techPickerHtml('stTechs', [], null)}`, () => {
          if (!guardLock()) return false;
          pushUndo('Affectation groupée'); const names = readTechPicker('stTechs');
          blks.forEach(x => setBlockTechs(x, names));
          audit('Affectation groupée', `${blks.length} blocs`); selBlocks.clear(); save(); render(); return true;
        });
      }
    });
  }
  function addBlockFromPM(pm, day, slot) {
    const b = S.normalizeBlock({ id: uid('BLK'), day, slot, type: 'Préventif', kind: 'zone', area: pm.area || 'SITE', title: pm.title, zones: pm.zone ? [pm.zone] : [], tagPattern: '', equipTags: pm.assetTag ? [pm.assetTag] : [], scopes: pm.scopes || [], trade: pm.trade || 'Électricité', team: db.teams[0], hours: +pm.duration || 1, periodicity: pm.periodicityType || 'Hebdomadaire', loto: !!pm.loto, active: true, notes: 'Lié à ' + pm.id, pmId: pm.id, validator: pm.validator || '' });
    db.weeklyMatrix.push(b); return b;
  }

  // ==================== PERSISTANCE DES FILTRES / LIEN PROFOND ====================
  const KEY_FILTERS = 'gmao_tsp3_filters_v1';
  function persistFilters() { try { localStorage.setItem(KEY_FILTERS, JSON.stringify({ wkF, consUI })); } catch (e) { /* quota : sans gravité */ } }
  function loadFilters() {
    try { const o = JSON.parse(localStorage.getItem(KEY_FILTERS) || 'null'); if (o) { wkF = { matrix: {}, print: {}, cal: {}, cons: {}, ...o.wkF }; consUI = { ...consUI, ...o.consUI }; } } catch (e) { /* ignore */ }
  }
  // #weekly/consolidated?week=AAAA-MM-JJ (cible du QR code imprimé)
  function applyHash() {
    const m = (location.hash || '').match(/^#weekly\/(interactive|print|consolidated)(?:\?(.*))?$/);
    if (!m) return;
    view = 'weekly'; subTabs.weekly = m[1];
    const wk = new URLSearchParams(m[2] || '').get('week');
    if (wk && /^\d{4}-\d{2}-\d{2}$/.test(wk)) db.settings.weekStart = wk;
    $$('#mainNav .nav-item').forEach(x => x.classList.toggle('active', x.dataset.view === view));
  }

  // ==================== ÉQUIPES & TECHNICIENS ====================

  function openTeamForm(old) {
    modal(old ? 'Renommer l’équipe' : 'Ajouter une équipe', `<div class="form-field"><label>Nom de l’équipe (FR / EN)</label><input id="teamInp" value="${esc(old || '')}"></div>`, () => {
      const v = $('#teamInp').value.trim(); if (!v) return false;
      if (db.teams.includes(v) && v !== old) { alert('Cette équipe existe déjà'); return false; }
      if (old) {
        db.teams = db.teams.map(x => x === old ? v : x);
        [db.weeklyMatrix, db.workorders, db.assets, db.staff].forEach(arr => arr.forEach(x => { if (x.team === old) x.team = v; }));
        audit('Équipe renommée', `${old} → ${v}`);
      } else { db.teams.push(v); audit('Équipe ajoutée', v); }
      save(); render(); return true;
    });
  }
  function deleteTeam(name) {
    const others = db.teams.filter(x => x !== name);
    if (!others.length) { alert('Au moins une équipe doit exister.'); return; }
    modal(`Supprimer l’équipe « ${esc(name)} »`, `<p class="small muted">Les blocs weekly, OT, équipements et techniciens rattachés seront réaffectés.</p>
      <div class="form-field"><label>Réaffecter à</label><select id="teamTo">${others.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>`, () => {
      const to = $('#teamTo').value;
      db.teams = others;
      [db.weeklyMatrix, db.workorders, db.assets, db.staff].forEach(arr => arr.forEach(x => { if (x.team === name) x.team = to; }));
      audit('Équipe supprimée', `${name} → ${to}`); save(); render(); return true;
    }, 'Supprimer');
  }
  function openStaffForm(id) {
    const s = id ? db.staff.find(x => x.id === id) : { certs: [], rate: 150, role: 'Technicien', area: 'SITE', trade: 'Électricité', team: db.teams[0] };
    modal(id ? `Modifier le technicien — ${esc(s.name)}` : 'Ajouter un technicien / intervenant', `<div class="form-grid">
      <div class="form-field"><label>Nom</label><input id="sfName" value="${esc(s.name || '')}"></div>
      <div class="form-field"><label>Fonction / Rôle</label><select id="sfRole">${[...new Set([...S.ROLES, s.role].filter(Boolean))].map(r => `<option ${s.role === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Métier</label><input id="sfTrade" value="${esc(s.trade || '')}"></div>
      <div class="form-field"><label>Groupe de poste (Normal / Shift 1–4)</label><select id="sfGroup">${['Normal', ...S.SHIFT_TEAMS].map(g => `<option value="${g}" ${(s.shiftGroup || 'Normal') === g ? 'selected' : ''}>${g === 'Normal' ? 'Normal (jour)' : crewName(g)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Équipe</label><select id="sfTeam">${db.teams.map(x => `<option ${s.team === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Area principale</label><select id="sfArea">${areaList().map(a => `<option value="${esc(a.code)}" ${s.area === a.code ? 'selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Taux horaire (DH/h)</label><input id="sfRate" type="number" min="0" value="${s.rate || 0}"></div>
      <div class="form-field full"><label class="tp-item"><input type="checkbox" id="sfExec" ${s.isExecutor !== false ? 'checked' : ''}> Exécutant — peut être affecté aux tâches (décochez pour un responsable / valideur)</label></div>
      <div class="form-field full"><label>Habilitations (une par ligne : Nom | AAAA-MM-JJ)</label><textarea id="sfCerts" rows="4">${esc((s.certs || []).map(c => `${c.name} | ${c.expiry}`).join('\n'))}</textarea></div>
    </div>`, () => {
      const name = $('#sfName').value.trim(); if (!name) { alert('Nom obligatoire'); return false; }
      const certs = $('#sfCerts').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, e] = l.split('|').map(x => x.trim()); return { name: n, expiry: e || '2099-12-31' }; });
      const obj = { ...s, id: s.id || uid('STF'), name, role: $('#sfRole').value, trade: $('#sfTrade').value.trim(), team: $('#sfTeam').value, shiftGroup: $('#sfGroup').value, isExecutor: $('#sfExec').checked, area: $('#sfArea').value, rate: +$('#sfRate').value || 0, certs };
      obj.executorOverride = obj.isExecutor !== !isRespPerson(obj, db.settings.responsibles);
      if (id && s.name !== name) {
        db.weeklyMatrix.forEach(b => { b.techs = (b.techs || []).map(x => x === s.name ? name : x); Object.keys(b.weekTechs || {}).forEach(k => { b.weekTechs[k] = b.weekTechs[k].map(x => x === s.name ? name : x); }); });
        db.workorders.forEach(w => { if (w.tech === s.name) w.tech = name; });
      }
      const i = db.staff.findIndex(x => x.id === obj.id);
      if (i >= 0) db.staff[i] = obj; else db.staff.push(obj);
      audit(id ? 'Technicien modifié' : 'Technicien ajouté', name); save(); render(); return true;
    });
  }
  function deleteStaff(id) {
    const s = db.staff.find(x => x.id === id); if (!s) return;
    if (!confirm(`Supprimer ${s.name} de la liste des techniciens ?`)) return;
    db.staff = db.staff.filter(x => x.id !== id);
    db.weeklyMatrix.forEach(b => { b.techs = (b.techs || []).filter(x => x !== s.name); Object.keys(b.weekTechs || {}).forEach(k => { b.weekTechs[k] = b.weekTechs[k].filter(x => x !== s.name); }); });
    db.workorders.forEach(w => { if (w.tech === s.name) w.tech = ''; });
    audit('Technicien supprimé', s.name); save(); render();
  }


  // ==================== POSTES / SHIFTS / ROTATION ====================

  const weekStartStr = () => db.settings.weekStart || nextMonday();
  const slotById = id => S.SLOTS.find(s => s.id === id) || S.SLOTS[0];
  const TYPE_COLOR = { 'Préventif': 'teal', 'Correctif': 'red', 'Routine': 'blue', 'Inspection': 'purple' };
  function slotCap(slotId, dayIdx) { return slotId === 'NORMAL' ? (S.NORMAL_HOURS[dayIdx] || 0) : 8; }
  function slotTime(slotId, dayIdx) { return slotId === 'NORMAL' ? S.NORMAL_TIMES[dayIdx] : slotById(slotId).time; }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
  // équipes (A–D) affectées à un poste (S1/S2/S3 ou 'R' = repos) à une date donnée
  function rotationTeams(post, dateStr) {
    const r = db.shiftRotation; const n = r.pattern.length;
    const d = daysBetween(r.anchor || dateStr, dateStr);
    return S.SHIFT_TEAMS.filter(tm => r.pattern[(((d + (Number(r.offsets[tm]) || 0)) % n) + n) % n] === post);
  }
  function slotTechs(slotId, dateStr) {
    if (slotId === 'NORMAL') return executors().filter(s => (s.shiftGroup || 'Normal') === 'Normal').map(s => s.name);
    const teams = rotationTeams(slotId, dateStr);
    return executors().filter(s => teams.includes(s.shiftGroup)).map(s => s.name);
  }
  function weekBlocks() { const ws = weekStartStr(); return db.weeklyMatrix.filter(b => !b.weekOf || b.weekOf === ws); }
  function slotLoad(slotId, dayIdx) {
    const ds = addDays(weekStartStr(), dayIdx);
    const blocks = weekBlocks().filter(b => b.day === dayIdx && (b.slot || 'NORMAL') === slotId);
    const hrs = blocks.filter(b => b.active).reduce((s, b) => s + (Number(b.hours) || 0), 0);
    const techs = slotTechs(slotId, ds);
    const base = slotCap(slotId, dayIdx);
    return { blocks, hrs, techs, cap: base * Math.max(1, techs.length), base };
  }
  function dayLoad(dayIdx) {
    const ls = S.SLOTS.map(s => slotLoad(s.id, dayIdx));
    return { hrs: ls.reduce((s, l) => s + l.hrs, 0), cap: ls.reduce((s, l) => s + l.cap, 0), blocks: ls.reduce((s, l) => s + l.blocks.length, 0) };
  }
  function equipSorted(list) { return [...new Set(list.map(a => a.tag))].sort((x, y) => String(x).localeCompare(String(y), undefined, { numeric: true })); }
  // Genre d'un TAG : G_BC_38 -> BC ; G_PM_15 -> PM ; G_FN_BR1 -> FN ; COMP-01 -> COMP
  function tagGenre(tag) {
    const p = String(tag).split(/[_\- ]/);
    if (p.length >= 3 && /^[A-Za-z]$/.test(p[0])) return (p[1].replace(/\d.*/, '') || p[1]).toUpperCase();
    const m = String(tag).match(/^[A-Za-z]+/); return m ? m[0].toUpperCase() : 'AUTRE';
  }
  // Équipements classés par genre : [['BC', [tags…]], ['PM', […]], …]
  function equipGroups(list) {
    const g = new Map();
    equipSorted(list).forEach(t => { const k = tagGenre(t); if (!g.has(k)) g.set(k, []); g.get(k).push(t); });
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }
  function equipString(list) { return equipGroups(list).map(([g, t]) => `${g} : ${t.join('|')}`).join(' ; '); }
  function equipHtml(list) { return equipGroups(list).map(([g, t]) => `<div class="eqg"><strong>${esc(g)}</strong> <span class="muted">(${t.length})</span> : ${esc(t.join('|')).replace(/\|/g, '|<wbr>')}</div>`).join(''); }
  function isoWeek(ds) {
    const d = new Date(ds + 'T00:00:00'); const day = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - day + 3);
    const first = new Date(d.getFullYear(), 0, 4);
    return { week: 1 + Math.round(((d - first) / 86400000 - 3 + ((first.getDay() + 6) % 7)) / 7), year: d.getFullYear() };
  }
  function planLabelOfRoutine(slotId, dayIdx) {
    if (slotId === 'NORMAL') return dayIdx <= 5 ? db.dailyNormal.map(r => r.task.split(' / ')[0].replace(/^NR\d+\s*/, '')).length + ' routines NR01–NR07' : '';
    return db.shiftRoutine.filter(r => slotIdOfLabel(r.shift) === slotId).length + ' points de routine poste';
  }


  // ==================== NOMS, AFFECTATIONS, VERROU ====================

  const isExecutor = s => s.isExecutor !== false;
  const executors = () => db.staff.filter(isExecutor);
  const isExecName = n => { const s = db.staff.find(x => x.name === n); return !s || isExecutor(s); };
  const respNames = () => (db.settings.responsibles || []).map(r => r.name);
  function validatorSelect(id, cur) {
    return `<select id="${id}"><option value="">— Aucun —</option>${respNames().map(n => `<option ${cur === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  }
  const crewName = k => (db.settings.crewNames || S.DEFAULT_CREW_NAMES)[k] || k;
  const SLOT_OF_LABEL_STATIC = { 'Normal': 'NORMAL', 'Poste 1': 'S1', 'Poste 2': 'S2', 'Poste 3': 'S3', 'Shift 1': 'S1', 'Shift 2': 'S2', 'Shift 3': 'S3' };
  const slotIdOfLabel = l => SLOT_OF_LABEL_STATIC[l] || 'NORMAL';
  function weekLocked() { return !!(db.settings.locks || {})[weekStartStr()]; }
  function guardLock() { return !weekLocked() || confirm('Ce plan est verrouillé (figé après la réunion hebdomadaire).\nModifier quand même (changement urgent) ?'); }
  // techniciens d'une tâche : propres à la semaine (tâche fixe) ou fixes (tâche ponctuelle)
  function blockTechs(b) {
    const ws = weekStartStr();
    if (!b.weekOf && b.weekTechs && Object.prototype.hasOwnProperty.call(b.weekTechs, ws)) return b.weekTechs[ws].filter(isExecName);
    return (b.techs || []).filter(isExecName);
  }
  function setBlockTechs(b, names) {
    if (b.weekOf) b.techs = names;
    else { b.weekTechs = b.weekTechs || {}; b.weekTechs[weekStartStr()] = names; }
  }
  function techDayHours(name, dayIdx) {
    return weekBlocks().filter(b => b.active && b.day === dayIdx && blockTechs(b).includes(name)).reduce((s, b) => s + (Number(b.hours) || 0), 0);
  }
  // Sélecteur de sous-zones (cases à cocher) : zones de l'area choisie + zones déjà cochées ; option « toutes les areas »
  function zonePickerHtml(id, area, selected, showAll) {
    const cnt = {}; const zoneArea = {};
    db.assets.forEach(a => { if (a.zone) { cnt[a.zone] = (cnt[a.zone] || 0) + 1; if (!zoneArea[a.zone]) zoneArea[a.zone] = a.areaGroup; } });
    const of = ar => [...new Set([...subsOf(ar), ...Object.keys(zoneArea).filter(z => zoneArea[z] === ar)])].sort((x, y) => x.localeCompare(y));
    const sel = new Set(selected.map(z => z.toLowerCase()));
    const item = z => `<label class="tp-item"><input type="checkbox" value="${esc(z)}" ${sel.has(z.toLowerCase()) ? 'checked' : ''}> ${esc(z)} <span class="muted">(${cnt[z] || 0})</span></label>`;
    const areas = showAll ? areaList().map(a => a.code) : [area];
    const shown = new Set();
    const groups = areas.map(ar => { const l = of(ar); l.forEach(z => shown.add(z.toLowerCase())); return l.length ? `<div class="tp-group"><div class="tp-title">${esc(ar)}</div>${l.map(item).join('')}</div>` : ''; }).join('');
    const extra = selected.filter(z => !shown.has(z.toLowerCase()));
    return `<div id="${id}" class="tech-picker">${groups || '<span class="muted small">Aucune sous-zone connue pour cette area.</span>'}
      ${extra.length ? `<div class="tp-group"><div class="tp-title">Cochées (hors liste de l’area)</div>${extra.map(item).join('')}</div>` : ''}
      <div class="tp-other"><label class="small"><input type="checkbox" data-zall ${showAll ? 'checked' : ''}> Afficher les sous-zones de toutes les areas</label>
      <button type="button" class="btn btn-xs btn-outline" data-znone>Tout décocher</button>
      <input id="${id}Other" placeholder="Autre sous-zone (hors liste), séparées par virgule"></div></div>`;
  }
  function readZonePicker(id) {
    const root = $('#' + id);
    const a = [...root.querySelectorAll('input[type=checkbox][value]:checked')].map(i => i.value);
    const o = ($('#' + id + 'Other').value || '').split(',').map(x => x.trim()).filter(Boolean);
    return [...new Set([...a, ...o])];
  }
  function techPickerHtml(id, selected, dateStr, slotId) {
    const duty = dateStr ? slotTechs(slotId || 'NORMAL', dateStr) : [];
    const groups = [['Normal', 'Normal (jour)'], ...S.SHIFT_TEAMS.map(k => [k, crewName(k)])];
    const names = executors().map(s => s.name);
    return `<div id="${id}" class="tech-picker">${groups.map(([g, lab]) => {
      const list = executors().filter(s => (s.shiftGroup || 'Normal') === g);
      if (!list.length) return '';
      return `<div class="tp-group"><div class="tp-title">${esc(lab)}</div>${list.map(s => `<label class="tp-item"><input type="checkbox" value="${esc(s.name)}" ${selected.includes(s.name) ? 'checked' : ''}> ${esc(s.name)}${duty.includes(s.name) ? ' <span class="tp-duty" title="De service ce jour sur ce poste">●</span>' : ''}</label>`).join('')}</div>`;
    }).join('')}<div class="tp-other"><input id="${id}Other" placeholder="Autre nom (hors liste), séparés par virgule" value="${esc(selected.filter(n => !names.includes(n)).join(', '))}"></div></div>`;
  }
  function readTechPicker(id) {
    const root = $('#' + id);
    const a = [...root.querySelectorAll('input[type=checkbox]:checked')].map(i => i.value);
    const o = ($('#' + id + 'Other').value || '').split(',').map(s => s.trim()).filter(Boolean);
    return [...new Set([...a, ...o])];
  }

  // ==================== ÉTALONNAGE ====================

  let calSel = new Set();
  const CAL_COLORS = { 'À jour': 'green', 'Bientôt': 'orange', 'En retard': 'red', 'À planifier': 'gray' };
  function flowInstruments(assets) {
    return assets.filter(a => a.class === 'Instrumentation' && (S.FLOW_FAMILIES.includes(String(a.code).toUpperCase()) || /d[eé]bit|flow/i.test(a.name || '')));
  }
  function newCalFromAsset(a) {
    return { id: uid('CAL'), tag: a.tag, desc: a.name, family: a.code, area: a.areaGroup || '', zone: a.zone || '', range: '', tolerance: '±1 %', periodicity: '12 mois', periodicityMonths: 12, lastCal: '', nextCal: '', standard: '', certificate: '', maxError: '', result: 'À planifier', notes: '' };
  }
  function addMonths(ds, n) { const d = new Date(ds + 'T00:00:00'); d.setMonth(d.getMonth() + (Number(n) || 0)); return d.toISOString().slice(0, 10); }
  function calStatus(c) {
    if (!c.nextCal) return 'À planifier';
    const d = daysBetween(todayStr(), c.nextCal);
    return d < 0 ? 'En retard' : d <= 30 ? 'Bientôt' : 'À jour';
  }
  function calInfo(c) { const a = assetByTag(c.tag) || {}; return { family: c.family || a.code || '', area: c.area || a.areaGroup || '', zone: c.zone || a.zone || '' }; }
  function calMatches(c) {
    const f = wkF.cal || {}; const i = calInfo(c);
    if (f.status && calStatus(c) !== f.status) return false;
    if (f.family && i.family !== f.family) return false;
    if (f.area && i.area !== f.area) return false;
    if (f.result && c.result !== f.result) return false;
    return wkHit('cal', c);
  }
  function renderCalibration() {
    const rows = db.calibrations.filter(calMatches);
    const fams = [...new Set(db.calibrations.map(c => calInfo(c).family).filter(Boolean))].sort();
    const results = [...new Set(db.calibrations.map(c => c.result).filter(Boolean))];
    const counts = ['En retard', 'Bientôt', 'À planifier', 'À jour'].map(s => `${pill(s, CAL_COLORS[s])} <strong>${db.calibrations.filter(c => calStatus(c) === s).length}</strong>`).join(' &nbsp; ');
    return `<div class="card">
        <div class="section-head"><h2>Registre d’Étalonnage & Métrologie</h2>
          <div class="actions">
            <button class="btn btn-sm btn-primary" data-act="cal-new">＋ Ajouter</button>
            <button class="btn btn-sm btn-outline" data-act="cal-import">⬇ Importer depuis le référentiel</button>
            <button class="btn btn-sm btn-outline" data-act="cal-export">Exporter CSV</button>
            <button class="btn btn-sm btn-danger" data-act="cal-del-sel">🗑 Supprimer la sélection (${calSel.size})</button>
            <button class="btn btn-sm btn-danger" data-act="cal-del-filtered">🗑 Supprimer le résultat filtré (${rows.length})</button>
          </div></div>
        <div class="small" style="margin-bottom:8px">${counts}</div>
        ${wkBar('cal',
          wkSel('cal', 'status', 'Tous statuts', ['En retard', 'Bientôt', 'À planifier', 'À jour']) +
          wkSel('cal', 'family', 'Toutes familles', fams) +
          wkSel('cal', 'area', 'Toutes areas', areaList().map(a => [a.code, a.code])) +
          wkSel('cal', 'result', 'Tous résultats', results),
          rows.length, db.calibrations.length)}
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th><input type="checkbox" id="calSelAll" title="Sélectionner le résultat affiché"></th><th>TAG Instrument</th><th>Famille · Area / Sous-zone</th><th>Plage / Tolérance</th><th>Étalon / Certificat</th><th>Dernier / Prochain</th><th>Statut</th><th>Résultat</th><th></th></tr></thead>
            <tbody>
              ${rows.map(c => { const i = calInfo(c); const st = calStatus(c); return `<tr>
                <td><input type="checkbox" data-cal-sel="${esc(c.id)}" ${calSel.has(c.id) ? 'checked' : ''}></td>
                <td><strong>${esc(c.tag)}</strong><br><span class="small muted">${esc(c.desc)}</span></td>
                <td class="small">${esc(i.family)} · ${esc(i.area)}<br><span class="muted">${esc(i.zone)}</span></td>
                <td class="small">${esc(c.range || '—')}<br><span class="muted">Tol : ${esc(c.tolerance || '—')}</span></td>
                <td class="small">${esc(c.standard || '—')}<br><span class="muted">${esc(c.certificate || '')}</span></td>
                <td class="small">${c.lastCal ? fmt(c.lastCal) : '—'}<br><strong>→ ${c.nextCal ? fmt(c.nextCal) : '—'}</strong></td>
                <td>${pill(st, CAL_COLORS[st])}</td>
                <td class="small">${esc(c.result || '—')}${c.maxError !== '' && c.maxError !== undefined ? `<br><span class="muted">écart max ${esc(c.maxError)}</span>` : ''}</td>
                <td><div class="actions"><button class="btn btn-xs btn-outline" data-cal-edit="${esc(c.id)}">✎</button><button class="btn btn-xs btn-danger" data-cal-del="${esc(c.id)}">✕</button></div></td>
              </tr>`; }).join('') || '<tr><td colspan="9" class="empty">Aucun instrument ne correspond</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
  }
  function openCalForm(c) {
    const isNew = !c;
    const x = c || { periodicityMonths: 12, tolerance: '±1 %', result: 'À planifier' };
    const instr = db.assets.filter(a => a.class === 'Instrumentation');
    modal(isNew ? 'Ajouter un étalonnage' : `Modifier l’étalonnage — ${esc(x.tag)}`, `<div class="form-grid">
      <div class="form-field"><label>TAG instrument</label><input id="clTag" list="clTags" value="${esc(x.tag || '')}"><datalist id="clTags">${instr.map(a => `<option value="${esc(a.tag)}">${esc(a.name)}</option>`).join('')}</datalist></div>
      <div class="form-field"><label>Désignation</label><input id="clDesc" value="${esc(x.desc || '')}"></div>
      <div class="form-field"><label>Plage de mesure</label><input id="clRange" value="${esc(x.range || '')}" placeholder="Ex : 0–100 m³/h"></div>
      <div class="form-field"><label>Tolérance</label><input id="clTol" value="${esc(x.tolerance || '')}"></div>
      <div class="form-field"><label>Périodicité (mois)</label><input id="clMonths" type="number" min="1" value="${x.periodicityMonths || 12}"></div>
      <div class="form-field"><label>Dernier étalonnage</label><input id="clLast" type="date" value="${esc(x.lastCal || '')}"></div>
      <div class="form-field"><label>Prochain étalonnage (auto si vide)</label><input id="clNext" type="date" value="${esc(x.nextCal || '')}"></div>
      <div class="form-field"><label>Étalon utilisé</label><input id="clStd" value="${esc(x.standard || '')}"></div>
      <div class="form-field"><label>N° certificat</label><input id="clCert" value="${esc(x.certificate || '')}"></div>
      <div class="form-field"><label>Écart max constaté</label><input id="clErr" value="${esc(x.maxError ?? '')}"></div>
      <div class="form-field"><label>Résultat</label><select id="clRes">${['À planifier', 'Conforme', 'Réglé / Adjusted', 'Non conforme'].map(r => `<option ${x.result === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="form-field full"><label>Remarques</label><textarea id="clNotes" rows="2">${esc(x.notes || '')}</textarea></div>
    </div>`, () => {
      const tag = $('#clTag').value.trim(); if (!tag) { alert('TAG obligatoire'); return false; }
      const a = assetByTag(tag) || {};
      const months = +$('#clMonths').value || 12;
      const last = $('#clLast').value;
      let next = $('#clNext').value;
      if (!next && last) next = addMonths(last, months);
      const obj = { ...(c || { id: uid('CAL') }), tag, desc: $('#clDesc').value.trim() || a.name || '', family: a.code || x.family || '', area: a.areaGroup || x.area || '', zone: a.zone || x.zone || '',
        range: $('#clRange').value.trim(), tolerance: $('#clTol').value.trim(), periodicityMonths: months, periodicity: months + ' mois', lastCal: last, nextCal: next,
        standard: $('#clStd').value.trim(), certificate: $('#clCert').value.trim(), maxError: $('#clErr').value.trim(), result: $('#clRes').value, notes: $('#clNotes').value.trim() };
      const i = db.calibrations.findIndex(z => z.id === obj.id);
      if (i >= 0) db.calibrations[i] = obj; else db.calibrations.unshift(obj);
      audit(isNew ? 'Étalonnage ajouté' : 'Étalonnage modifié', tag); save(); render(); return true;
    });
    const recompute = () => { const l = $('#clLast').value; if (l && !$('#clNext').dataset.manual) $('#clNext').value = addMonths(l, +$('#clMonths').value || 12); };
    $('#clLast').onchange = recompute; $('#clMonths').onchange = recompute;
    $('#clNext').onchange = () => { $('#clNext').dataset.manual = '1'; };
    $('#clTag').onchange = () => { const a = assetByTag($('#clTag').value.trim()); if (a && a.name && !$('#clDesc').value) $('#clDesc').value = a.name; };
  }
  function openCalImport() {
    const fams = {};
    db.assets.filter(a => a.class === 'Instrumentation').forEach(a => { fams[a.code] = (fams[a.code] || 0) + 1; });
    const inList = new Set(db.calibrations.map(c => c.tag));
    modal('Importer des instruments depuis le référentiel', `<p class="small muted">Cochez les familles à importer. Les instruments déjà présents ne sont pas dupliqués. Vous pourrez ensuite filtrer puis supprimer.</p>
      <div class="tech-picker">${Object.entries(fams).sort().map(([f, n]) => `<label class="tp-item"><input type="checkbox" value="${esc(f)}" ${S.FLOW_FAMILIES.includes(f) ? 'checked' : ''}> <strong>${esc(f)}</strong> — ${n} instrument(s)${S.FLOW_FAMILIES.includes(f) ? ' · débit' : ''} <span class="small muted">(${db.assets.filter(a => a.class === 'Instrumentation' && a.code === f && !inList.has(a.tag)).length} à ajouter)</span></label>`).join('')}</div>`, () => {
      const sel = [...document.querySelectorAll('#modalRoot .tech-picker input:checked')].map(i => i.value);
      let n = 0;
      db.assets.filter(a => a.class === 'Instrumentation' && sel.includes(a.code)).forEach(a => { if (!db.calibrations.some(c => c.tag === a.tag)) { db.calibrations.push(newCalFromAsset(a)); n++; } });
      audit('Import étalonnage', `${n} instruments (${sel.join(', ')})`); save(); render(); toast(`${n} instrument(s) ajouté(s)`); return true;
    }, 'Importer');
  }
  function exportCalCSV() {
    const rows = [['TAG', 'Désignation', 'Famille', 'Area', 'Sous-zone', 'Plage', 'Tolérance', 'Périodicité (mois)', 'Dernier', 'Prochain', 'Statut', 'Étalon', 'Certificat', 'Écart max', 'Résultat', 'Remarques'],
      ...db.calibrations.filter(calMatches).map(c => { const i = calInfo(c); return [c.tag, c.desc, i.family, i.area, i.zone, c.range, c.tolerance, c.periodicityMonths || '', c.lastCal, c.nextCal, calStatus(c), c.standard, c.certificate, c.maxError, c.result, c.notes]; })];
    const csv = rows.map(r => r.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(';')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'etalonnage-tsp3.csv'; a.click();
  }

  // ==================== FILTRES WEEKLY & ROUTINES ====================

  function wkVal(tab, k) { return (wkF[tab] || {})[k] || ''; }
  function wkSel(tab, k, label, opts) {
    const v = wkVal(tab, k);
    return `<select class="field field-sm" data-wkf="${tab}:${k}" title="${esc(label)}"><option value="">${esc(label)}</option>${opts.map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
  }
  function wkBar(tab, selects, shown, total) {
    const active = Object.values(wkF[tab] || {}).some(Boolean);
    return `<div class="card wk-filters">
      <input class="search" data-wkf="${tab}:q" placeholder="🔎 Filtrer : titre, zone, tâche, TAG, remarque…" value="${esc(wkVal(tab, 'q'))}">
      ${selects}
      <button class="btn btn-xs btn-outline" data-wkf-reset="${tab}" ${active ? '' : 'disabled'}>Réinitialiser</button>
      <span class="small muted">${shown} / ${total} affiché(s)</span></div>`;
  }
  function wkHit(tab, obj) { const q = wkVal(tab, 'q').toLowerCase(); return !q || JSON.stringify(obj).toLowerCase().includes(q); }
  function techOptions() { return executors().map(s => s.name); }
  const PLAN_STATES = ['Non planifié', 'Planifié', 'En cours', 'Réalisé'];
  function blockPlanState(b) {
    const start = db.settings.weekStart || nextMonday();
    const planned = addDays(start, b.day);
    const w = db.workorders.filter(x => x.blockId === b.id && x.planned === planned);
    if (!w.length) return 'Non planifié';
    if (w.every(x => /Terminé|Clôturé|Completed|Closed/.test(x.status))) return 'Réalisé';
    if (w.some(x => /Cours|progress/i.test(x.status))) return 'En cours';
    return 'Planifié';
  }
  function blockMatchesTab(b, tab) {
    const f = wkF[tab] || {};
    if (f.day !== undefined && f.day !== '' && String(b.day) !== String(f.day)) return false;
    if (f.slot && (b.slot || 'NORMAL') !== f.slot) return false;
    if (f.type && (b.type || 'Préventif') !== f.type) return false;
    if (f.area && b.area !== f.area) return false;
    if (f.kind && (b.kind || 'zone') !== f.kind) return false;
    if (f.team && b.team !== f.team) return false;
    if (f.tech && !blockTechs(b, addDays(weekStartStr(), b.day)).includes(f.tech)) return false;
    if (f.loto && (f.loto === '1') !== !!b.loto) return false;
    if (f.active && (f.active === '1') !== (b.active !== false)) return false;
    if (f.plan && blockPlanState(b) !== f.plan) return false;
    return wkHit(tab, { ...b, zonesList: b.zones, tags: b.equipTags });
  }
  function blockMatches(b) { return blockMatchesTab(b, 'matrix'); }

  // ==================== RENDER & EVENTS ====================

  function render() {
    const titles = {
      dashboard: 'Tableau de bord / Dashboard',
      weekly: 'Plan Weekly & Routines',
      tasks: 'Tâches & Périodicité',
      checklists: 'Rondes & Checklists FR/EN',
      workorders: 'DI & Ordres de travail',
      assets: 'Équipements & Composants',
      operations: 'Magasin, HSE & Étalonnage',
      history: 'Historique & KPI',
      settings: 'Paramètres / Settings'
    };
    $('#viewTitle').textContent = titles[view] || 'GMAO TSP3';
    $('#userLabel').textContent = db.settings.user;

    const roleSel = $('#roleSelect');
    if (roleSel && !roleSel.options.length) {
      roleSel.innerHTML = S.ROLES.map(r => `<option ${db.settings.role === r ? 'selected' : ''}>${esc(r)}</option>`).join('');
      roleSel.onchange = e => { db.settings.role = e.target.value; save(); render(); toast('Rôle : ' + e.target.value); };
    }

    const viewFn = {
      dashboard: renderDashboard,
      weekly: renderWeekly,
      tasks: renderTasks,
      checklists: renderChecklists,
      workorders: renderWorkOrders,
      assets: renderAssets,
      operations: renderOperations,
      history: renderHistoryKPI,
      settings: renderSettings
    }[view] || renderDashboard;

    $('#content').innerHTML = viewFn();
    bind();
  }

  function bind() {
    $$('[data-goto]').forEach(b => b.onclick = () => {
      view = b.dataset.goto;
      $$('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.view === view));
      render();
    });

    $$('[data-subtab]').forEach(b => b.onclick = () => {
      const [k, v] = b.dataset.subtab.split(':');
      subTabs[k] = v;
      render();
    });

    $$('[data-womode]').forEach(b => b.onclick = () => { subTabs.woMode = b.dataset.womode; render(); });

    // Drag and Drop on Weekly Matrix
    $$('.zone-block[draggable="true"]').forEach(el => {
      el.ondragstart = e => {
        dragBlockId = el.dataset.blockId;
        e.dataTransfer?.setData('text/plain', dragBlockId);
      };
    });
    $$('[data-drop-day]').forEach(col => {
      col.ondragover = e => { e.preventDefault(); col.classList.add('drag-over'); };
      col.ondragleave = () => col.classList.remove('drag-over');
      col.ondrop = e => {
        e.preventDefault();
        col.classList.remove('drag-over');
        const id = dragBlockId || e.dataTransfer?.getData('text/plain');
        const targetDay = +col.dataset.dropDay;
        const targetSlot = e.target.closest?.('[data-drop-slot]')?.dataset.dropSlot;
        const blk = db.weeklyMatrix.find(b => b.id === id);
        if (blk && !guardLock()) { dragBlockId = null; return; }
        if (blk) pushUndo('Déplacement');
        if (blk && (blk.day !== targetDay || (targetSlot && targetSlot !== (blk.slot || 'NORMAL')))) {
          blk.day = targetDay;
          if (targetSlot) blk.slot = targetSlot;
          audit('Bloc déplacé (Drag&Drop)', `${blk.title} → ${S.DAYS[targetDay].fr}`);
          save(); render();
          toast(`${blk.title} déplacé au ${S.DAYS[targetDay].fr}`);
        }
        dragBlockId = null;
      };
    });

    $$('.zone-block[data-block-id]').forEach(el => el.addEventListener('click', e => {
      if (!(e.ctrlKey || e.metaKey) || e.target.closest('button,select,summary')) return;
      e.preventDefault();
      const id = el.dataset.blockId; selBlocks.has(id) ? selBlocks.delete(id) : selBlocks.add(id);
      el.classList.toggle('selected', selBlocks.has(id)); updateSelBar();
    }));
    bindSelBar();
    $$('[data-cell-pm]').forEach(s => s.onchange = () => {
      const pm = db.pmTasks.find(p => p.id === s.value); if (!pm || !guardLock()) { s.value = ''; return; }
      const [dy, sl] = s.dataset.cellPm.split(':'); pushUndo('Ajout PM');
      addBlockFromPM(pm, +dy, sl); audit('Bloc créé depuis PM', pm.title); save(); render(); toast('Tâche PM ajoutée au plan');
    });
    $$('[data-edit-techs]').forEach(b => b.onclick = () => openTechsEdit(db.weeklyMatrix.find(x => x.id === b.dataset.editTechs)));
    $$('[data-dup-block]').forEach(b => b.onclick = () => openDuplicate(db.weeklyMatrix.find(x => x.id === b.dataset.dupBlock)));
    $$('[data-cell-add]').forEach(b => b.onclick = () => { const [dy, sl] = b.dataset.cellAdd.split(':'); openQuickAdd({ day: +dy, slot: sl }); });
    $$('[data-po]').forEach(el => el.addEventListener('change', () => {
      const k = el.dataset.po, o = db.settings.printOpts;
      if (k.startsWith('sec:')) o.sections[k.slice(4)] = el.checked;
      else o[k] = el.type === 'checkbox' ? el.checked : el.value;
      save(); render();
    }));
    $$('[data-po-col]').forEach(el => el.addEventListener('change', () => { const o = db.settings.printOpts, c = el.dataset.poCol; const set = new Set(o.hiddenCols || []); el.checked ? set.delete(c) : set.add(c); o.hiddenCols = [...set]; save(); render(); }));
    $$('[data-po-w]').forEach(el => el.addEventListener('change', () => { const o = db.settings.printOpts; o.colW = o.colW || {}; const v = parseFloat(el.value); if (v > 0) o.colW[el.dataset.poW] = Math.min(80, v); else delete o.colW[el.dataset.poW]; save(); render(); }));
    $('#colWReset')?.addEventListener('click', () => { db.settings.printOpts.colW = {}; save(); render(); toast('Largeurs par défaut'); });
    $$('[data-ps-hide]').forEach(b => b.onclick = () => { const o = db.settings.printOpts, k = weekStartStr() + '|' + b.dataset.psHide; const set = new Set(o.hiddenRows || []); if (o.hideWOs && b.dataset.psHide.startsWith('O:')) { o.hideWOs = false; db.workorders.forEach(w => set.add(weekStartStr() + '|O:' + w.id)); set.delete(k); } else set.has(k) ? set.delete(k) : set.add(k); o.hiddenRows = [...set]; save(); render(); });
    $('#logo2File')?.addEventListener('change', e => { const f = e.target.files?.[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => { db.settings.logo2 = fr.result; save(); render(); toast('2ᵉ logo enregistré'); }; fr.readAsDataURL(f); });
    $('#printPerPage')?.addEventListener('change', e => { db.settings.printPerPage = e.target.checked; save(); render(); });
    // Étalonnage
    const calBtn = () => { const bb = $('[data-act="cal-del-sel"]'); if (bb) bb.textContent = `🗑 Supprimer la sélection (${calSel.size})`; };
    $$('[data-cal-sel]').forEach(cb => cb.onchange = () => { cb.checked ? calSel.add(cb.dataset.calSel) : calSel.delete(cb.dataset.calSel); calBtn(); });
    $('#calSelAll')?.addEventListener('change', e => { $$('[data-cal-sel]').forEach(cb => { cb.checked = e.target.checked; e.target.checked ? calSel.add(cb.dataset.calSel) : calSel.delete(cb.dataset.calSel); }); calBtn(); });
    $$('[data-cal-edit]').forEach(b => b.onclick = () => openCalForm(db.calibrations.find(c => c.id === b.dataset.calEdit)));
    $$('[data-cal-del]').forEach(b => b.onclick = () => {
      const c = db.calibrations.find(x => x.id === b.dataset.calDel);
      if (!c || !confirm(`Supprimer l’étalonnage de ${c.tag} ?`)) return;
      db.calibrations = db.calibrations.filter(x => x.id !== c.id); calSel.delete(c.id); audit('Étalonnage supprimé', c.tag); save(); render();
    });
    $$('[data-slot-block]').forEach(b => b.onclick = () => {
      const [id, delta] = b.dataset.slotBlock.split(':');
      const blk = db.weeklyMatrix.find(x => x.id === id); if (!blk || !guardLock()) return;
      pushUndo('Changement de poste');
      const i = S.SLOTS.findIndex(s => s.id === (blk.slot || 'NORMAL'));
      blk.slot = S.SLOTS[(i + Number(delta) + S.SLOTS.length) % S.SLOTS.length].id;
      audit('Poste modifié', `${blk.title} → ${slotById(blk.slot).label}`); save(); render();
    });
    $('#logoFile')?.addEventListener('change', e => {
      const file = e.target.files?.[0]; if (!file) return;
      const fr = new FileReader();
      fr.onload = () => { db.settings.logo = fr.result; save(); render(); toast('Logo enregistré'); };
      fr.readAsDataURL(file);
    });
    $$('[data-move-block]').forEach(b => b.onclick = () => {
      const [id, delta] = b.dataset.moveBlock.split(':');
      const blk = db.weeklyMatrix.find(x => x.id === id);
      if (!blk || !guardLock()) return;
      pushUndo('Changement de jour');
      const nd = (blk.day + Number(delta) + 7) % 7;
      blk.day = nd;
      audit('Bloc déplacé', `${blk.title} → ${S.DAYS[nd].fr}`);
      save(); render();
    });

    $$('[data-edit-block]').forEach(b => b.onclick = () => openBlockForm(db.weeklyMatrix.find(x => x.id === b.dataset.editBlock)));
    $$('[data-block-assets]').forEach(b => b.onclick = () => openBlockAssetsModal(db.weeklyMatrix.find(x => x.id === b.dataset.blockAssets)));

    // Daily normal & shift toggles
    const nrStates = ['Open', 'OK', 'Anomalie', 'N/A'];
    $$('[data-toggle-nr]').forEach(b => b.onclick = () => {
      const [id, di] = b.dataset.toggleNr.split(':');
      const row = db.dailyNormal.find(r => r.id === id);
      if (!row) return;
      const cur = nrStates.indexOf(row.days[+di]);
      row.days[+di] = nrStates[(cur + 1) % nrStates.length];
      save(); render();
    });
    $$('[data-toggle-shift]').forEach(b => b.onclick = () => {
      const row = db.shiftRoutine.find(r => r.id === b.dataset.toggleShift);
      if (!row) return;
      const cur = nrStates.indexOf(row.status);
      row.status = nrStates[(cur + 1) % nrStates.length];
      save(); render();
    });
    $$('[data-shift-note]').forEach(inp => inp.onchange = () => {
      const row = db.shiftRoutine.find(r => r.id === inp.dataset.shiftNote);
      if (row) { row.owner = inp.value; save(); }
    });
    $$('[data-toggle-reg]').forEach(b => b.onclick = () => {
      const r = db.areaRegister.find(x => x.id === b.dataset.toggleReg);
      if (r) { r.status = r.status === 'Validé' ? 'À confirmer' : 'Validé'; save(); render(); }
    });

    // DI & OT buttons
    $$('[data-di-from-text]').forEach(b => b.onclick = () => openDIForm({ description: b.dataset.diFromText }));
    $$('[data-di-asset]').forEach(b => b.onclick = () => openDIForm({ equipment: b.dataset.diAsset }));
    $$('[data-di-to-wo]').forEach(b => b.onclick = () => {
      const r = db.requests.find(x => x.id === b.dataset.diToWo);
      if (!r) return;
      const woId = uid('OT');
      r.status = 'Transformée en OT';
      r.woId = woId;
      db.workorders.unshift({
        id: woId, origin: 'DI ' + r.id, diId: r.id, equipment: r.equipment,
        title: r.description, type: 'Correctif / Corrective', trade: 'Électricité & Instrumentation',
        team: db.teams[0], planned: todayStr(), shift: 'Normal', duration: 2,
        priority: r.urgency, status: 'À planifier / To schedule', loto: true,
        lotoValidated: false, permitValidated: false, partsUsed: [], laborRate: 160, extraCost: 0,
        steps: 'Diagnostic terrain, consignation LOTO si requis, réparation, test remise en service.', safety: 'LOTO & Permis requis avant exécution.', followup: ''
      });
      audit('DI transformée en OT', `${r.id} → ${woId}`);
      save(); render();
      toast(`${r.id} convertie en ${woId}`);
    });
    $$('[data-reject-di]').forEach(b => b.onclick = () => {
      const r = db.requests.find(x => x.id === b.dataset.rejectDi);
      if (!r) return;
      const reason = prompt('Motif du rejet :');
      if (!reason) return;
      r.status = 'Rejetée'; r.rejectReason = reason;
      save(); render();
    });
    $$('[data-wo-sel]').forEach(c => c.onchange = () => { c.checked ? woSel.add(c.dataset.woSel) : woSel.delete(c.dataset.woSel); const b = $('[data-act="del-wo-sel"]'); if (b) b.textContent = `🗑 Supprimer la sélection (${woSel.size})`; });
    $('#woSelAll')?.addEventListener('change', e => { filteredWOs().forEach(o => e.target.checked ? woSel.add(o.id) : woSel.delete(o.id)); render(); });
    $$('[data-del-wo]').forEach(b => b.onclick = () => { const w = db.workorders.find(x => x.id === b.dataset.delWo); if (!w || !confirm(`Supprimer l’OT ${w.id} (${w.title}) ?`)) return; db.workorders = db.workorders.filter(x => x.id !== w.id); woSel.delete(w.id); audit('OT supprimé', w.id); save(); render(); });
    $$('[data-edit-di]').forEach(b => b.onclick = () => { const r = db.requests.find(x => x.id === b.dataset.editDi); if (r) openDIForm({ ...r, _edit: true }); });
    $$('[data-del-di]').forEach(b => b.onclick = () => { const r = db.requests.find(x => x.id === b.dataset.delDi); if (!r || !confirm(`Supprimer la DI ${r.id} ?`)) return; db.requests = db.requests.filter(x => x.id !== r.id); audit('DI supprimée', r.id); save(); render(); });
    $$('[data-edit-wo]').forEach(b => b.onclick = () => openWOForm(db.workorders.find(w => w.id === b.dataset.editWo)));

    // PM Tasks actions
    $$('[data-exec-pm]').forEach(b => b.onclick = () => {
      const p = db.pmTasks.find(x => x.id === b.dataset.execPm);
      if (!p) return;
      p.lastDone = todayStr();
      if (p.periodicityType === 'Compteur (heures)') p.lastCounter = assetByTag(p.assetTag).hoursRun || p.lastCounter;
      audit('Tâche périodique exécutée', p.title);
      save(); render();
      toast(`${p.id} marquée exécutée`);
    });
    $$('[data-wo-from-pm]').forEach(b => b.onclick = () => {
      const p = db.pmTasks.find(x => x.id === b.dataset.woFromPm);
      if (p) openWOForm({ equipment: p.assetTag, title: p.title, duration: p.duration, trade: p.trade, loto: p.loto, type: 'Préventif / Preventive', steps: (p.scopes || []).join(', ') });
    });
    $$('[data-edit-pm]').forEach(b => b.onclick = () => openPMForm(db.pmTasks.find(x => x.id === b.dataset.editPm)));

    // Checklists
    $$('[data-run-checklist]').forEach(b => b.onclick = () => openChecklistRunner(b.dataset.runChecklist));
    $$('[data-run-model]').forEach(b => b.onclick = () => openChecklistRunner('', b.dataset.runModel));
    $('#roundDaySelect')?.addEventListener('change', e => { selectedRoundDay = +e.target.value; render(); });

    // Assets & Tree
    $$('[data-tree-area]').forEach(b => b.onclick = () => { assetTreeFilter = { area: b.dataset.treeArea, zone: '' }; render(); });
    $$('[data-tree-zone]').forEach(b => b.onclick = () => { const [area, zone] = b.dataset.treeZone.split('::'); assetTreeFilter = { area, zone }; render(); });
    $$('[data-tree-reset]').forEach(b => b.onclick = () => { assetTreeFilter = { area: '', zone: '' }; render(); });
    $$('[data-inspect-asset]').forEach(b => b.onclick = () => openAssetDetail(db.assets.find(a => a.id === b.dataset.inspectAsset)));
    $$('[data-dup-asset]').forEach(b => b.onclick = () => {
      const src = db.assets.find(a => a.id === b.dataset.dupAsset);
      if (!src) return;
      openAssetDetail({ ...src, id: undefined, tag: src.tag + '_COPY', mp2Code: '' });
    });

    // Stock, Safety, Calibration
    $$('[data-stock-move]').forEach(b => b.onclick = () => {
      const [id, dir] = b.dataset.stockMove.split(':');
      const p = db.parts.find(x => x.id === id);
      if (!p) return;
      const q = +(prompt(`Quantité (${dir === 'in' ? 'Entrée' : 'Sortie'}) pour ${p.code} :`, '1') || 0);
      if (q <= 0) return;
      if (dir === 'out' && p.qty < q) { alert('Stock insuffisant'); return; }
      p.qty += dir === 'in' ? q : -q;
      db.stockMoves.unshift({ date: todayStr(), part: p.code, type: dir === 'in' ? 'Entrée' : 'Sortie', qty: q });
      save(); render();
    });
    $$('[data-deloto]').forEach(b => b.onclick = () => {
      const l = db.lotoLogs.find(x => x.id === b.dataset.deloto);
      if (l) { l.status = 'Déconsigné'; save(); render(); toast(`LOTO ${l.tag} clôturé`); }
    });

    // Global toolbar actions
    $$('[data-act]').forEach(b => b.onclick = () => {
      const a = b.dataset.act;
      if (a === 'generate-week') generateWeeklyWOs();
      else if (a === 'new-block') openBlockForm({});
      else if (a === 'conf-settings') openConfSettings();
      else if (a === 'remove-logo2') { db.settings.logo2 = ''; save(); render(); }
      else if (a === 'ps-show-all') { printOpts().hiddenRows = []; printOpts().hideWOs = false; save(); render(); }
      else if (a === 'del-wo-sel' || a === 'del-wo-filtered') {
        const ids = a === 'del-wo-sel' ? [...woSel] : filteredWOs().map(o => o.id);
        if (!ids.length || !confirm(`Supprimer définitivement ${ids.length} OT ?`)) return;
        db.workorders = db.workorders.filter(o => !ids.includes(o.id)); woSel.clear(); audit('OT supprimés', ids.length + ' OT'); save(); render();
      }
      else if (a === 'apply-preset') {
        const p = $('#presetSelect')?.value || 'TSP3_USER';
        if (!confirm('Remplacer la matrice hebdomadaire actuelle par ce modèle ?')) return;
        pushUndo('Chargement du modèle');
        db.settings.matrixPreset = p;
        db.weeklyMatrix = presetBlocks(p);
        audit('Modèle weekly chargé', p);
        save(); render();
        toast('Modèle weekly appliqué');
      }
      else if (a === 'export-weekly-csv') exportWeeklyCSV();
      else if (a === 'print') { if (view === 'weekly' && subTabs.weekly === 'print') snapshotPlan(); window.print(); }
      else if (a === 'print-cons') { document.body.classList.add('print-cons'); const done = () => document.body.classList.remove('print-cons'); window.addEventListener('afterprint', done, { once: true }); setTimeout(done, 4000); window.print(); }
      else if (a === 'new-pm') openPMForm({});
      else if (a === 'generate-due-pm') { generateWeeklyWOs(); view = 'workorders'; render(); }
      else if (a === 'start-any-checklist') openChecklistRunner();
      else if (a === 'new-di') openDIForm({});
      else if (a === 'new-wo') openWOForm({});
      else if (a === 'new-asset') openAssetDetail({ class: 'Equipment', areaGroup: (assetTreeFilter.area || 'GRA'), zone: assetTreeFilter.zone || '', state: 'En service', criticality: 'B' });
      else if (a === 'new-part') {
        const code = prompt('Code article :'); const name = prompt('Désignation :');
        if (!code || !name) return;
        db.parts.unshift({ id: uid('PRT'), code, name, ref: '—', location: 'Magasin', qty: 5, min: 2, max: 10, unit: 'pcs', price: 500, critical: false, compatible: 'TSP3' });
        save(); render();
      }
      else if (a === 'new-loto') {
        const tag = prompt('TAG équipement à consigner :');
        if (!tag) return;
        db.lotoLogs.unshift({ id: uid('LOTO'), tag, date: todayStr(), by: db.settings.user, points: 'Sectionneur local + MCC', vat: true, status: 'Consigné' });
        save(); render();
      }
      else if (a === 'new-cal') {
        const tag = prompt('TAG instrument :');
        if (!tag) return;
        const nextCal = addDays(todayStr(), 365);
        db.calibrations.unshift({ id: uid('CAL'), tag, desc: assetByTag(tag).name, range: 'Standard', tolerance: '±0.5 %', periodicity: '12 mois', lastCal: todayStr(), nextCal, standard: 'Calibrateur certifié', maxError: 0.1, result: 'Conforme' });
        save(); render();
      }
      else if (a === 'export') exportAll();
      else if (a === 'merge-embedded') mergeEmbeddedData();
      else if (a === 'resp-new') openRespForm(-1);
      else if (a === 'export-history') exportJSON(db.history, 'historique-tsp3.json');
      else if (a === 'import') openImportDialog();
      else if (a === 'capacity') modal('Capacité journalière', `<div class="form-field"><label>Heures par jour</label><input id="capInp" type="number" min="1" value="${db.settings.capacity}"></div>`, () => { db.settings.capacity = +$('#capInp').value || 8; save(); render(); });
      else if (a === 'new-team') openTeamForm('');
      else if (a === 'quick-add') openQuickAdd();
      else if (a === 'undo') doUndo();
      else if (a === 'redo') doRedo();
      else if (a === 'toggle-compact') { db.settings.weeklyCompact = !db.settings.weeklyCompact; save(); render(); }
      else if (a === 'auto-assign') autoAssignWeek();
      else if (a === 'toggle-lock') {
        const ws = weekStartStr(); db.settings.locks = db.settings.locks || {};
        if (db.settings.locks[ws]) delete db.settings.locks[ws]; else db.settings.locks[ws] = { at: todayStr(), by: db.settings.user };
        audit(db.settings.locks[ws] ? 'Plan verrouillé' : 'Plan déverrouillé', ws); save(); render();
      }
      else if (a === 'cal-new') openCalForm(null);
      else if (a === 'cal-import') openCalImport();
      else if (a === 'cal-export') exportCalCSV();
      else if (a === 'cal-del-sel') {
        if (!calSel.size) { toast('Cochez d’abord des lignes'); return; }
        if (!confirm(`Supprimer ${calSel.size} ligne(s) d’étalonnage ?`)) return;
        db.calibrations = db.calibrations.filter(c => !calSel.has(c.id)); audit('Étalonnage : suppression multiple', String(calSel.size)); calSel = new Set(); save(); render();
      }
      else if (a === 'cal-del-filtered') {
        const ids = new Set(db.calibrations.filter(calMatches).map(c => c.id));
        if (!ids.size) { toast('Aucune ligne dans le résultat'); return; }
        if (!confirm(`Supprimer les ${ids.size} ligne(s) du résultat filtré${ids.size === db.calibrations.length ? ' (= TOUTE la liste)' : ''} ?`)) return;
        db.calibrations = db.calibrations.filter(c => !ids.has(c.id)); audit('Étalonnage : suppression du résultat filtré', String(ids.size)); calSel = new Set(); save(); render();
      }
      else if (a === 'new-corrective') {
        const todayIdx = Math.max(0, Math.min(6, daysBetween(weekStartStr(), todayStr())));
        openBlockForm({ type: 'Correctif', kind: 'recurring', day: todayIdx, slot: 'NORMAL', hours: 1, periodicity: 'Ponctuelle', weekOf: weekStartStr(), area: 'SITE', active: true });
      }
      else if (a === 'remove-logo') { db.settings.logo = ''; save(); render(); }
      else if (a === 'print-settings') openPrintSettings();
      else if (a === 'rotation') openRotationForm();
      else if (a === 'new-staff') openStaffForm('');
      else if (a === 'manage-areas') openAreasManager();
      else if (a === 'bulk-assign') openBulkAssign();
      else if (a === 'clean-assets') { const r = migrate(db, true); save(); render(); toast(`${r.removed} brosses CA supprimées · ${r.translated} désignations corrigées`); }
      else if (a === 'reset' && confirm('Réinitialiser toutes les données locales avec le référentiel intégré ?')) {
        localStorage.removeItem(KEY_V3);
        db = buildSeedDB(null);
        save(); render();
        toast('GMAO réinitialisée');
      }
    });

    // Filtres Weekly & Routines
    $$('[data-wkf]').forEach(el => {
      const [tab, k] = el.dataset.wkf.split(':');
      const isInput = el.tagName === 'INPUT';
      el.addEventListener(isInput ? 'input' : 'change', () => {
        wkF[tab] = wkF[tab] || {};
        wkF[tab][k] = el.value; persistFilters();
        const pos = isInput ? el.selectionStart : 0;
        const key = el.dataset.wkf;
        render();
        if (isInput) { const n = document.querySelector(`[data-wkf="${key}"]`); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } } }
      });
    });
    $$('[data-wkf-reset]').forEach(b => b.onclick = () => { wkF[b.dataset.wkfReset] = {}; persistFilters(); render(); });
    bindConsolidated();
    $$('[data-conf-ign]').forEach(b => b.onclick = e => { e.stopPropagation(); db.settings.ignoreConf = { ...(db.settings.ignoreConf || {}), [b.dataset.confIgn]: true }; audit('Type d’alerte masqué', b.dataset.confIgn); save(); render(); toast('Alerte masquée — réglable dans « Alertes »'); });

    // Sélection d'équipements & équipes / techniciens
    $$('[data-sel-asset]').forEach(cb => cb.onchange = () => {
      cb.checked ? assetSel.add(cb.dataset.selAsset) : assetSel.delete(cb.dataset.selAsset);
      const bb = $('#bulkBtn'); if (bb) bb.textContent = `⇄ Affecter la sélection (${assetSel.size})`;
    });
    $('#selAllAssets')?.addEventListener('change', e => {
      $$('[data-sel-asset]').forEach(cb => { cb.checked = e.target.checked; e.target.checked ? assetSel.add(cb.dataset.selAsset) : assetSel.delete(cb.dataset.selAsset); });
      const bb = $('#bulkBtn'); if (bb) bb.textContent = `⇄ Affecter la sélection (${assetSel.size})`;
    });
    $$('[data-resp-edit]').forEach(b => b.onclick = () => openRespForm(+b.dataset.respEdit));
    $$('[data-resp-del]').forEach(b => b.onclick = () => { const r = db.settings.responsibles[+b.dataset.respDel]; if (r && confirm(`Retirer ${r.name} des responsables ?`)) { db.settings.responsibles.splice(+b.dataset.respDel, 1); audit('Responsable retiré', r.name); save(); render(); } });
    $$('[data-team-edit]').forEach(b => b.onclick = () => openTeamForm(b.dataset.teamEdit));
    $$('[data-team-del]').forEach(b => b.onclick = () => deleteTeam(b.dataset.teamDel));
    $$('[data-edit-staff]').forEach(b => b.onclick = () => openStaffForm(b.dataset.editStaff));
    $$('[data-del-staff]').forEach(b => b.onclick = () => deleteStaff(b.dataset.delStaff));

    // Live filters
    $('#weekStart')?.addEventListener('change', e => { db.settings.weekStart = e.target.value; save(); render(); });
    $('#pmSearch')?.addEventListener('input', () => { const pos = $('#pmSearch').selectionStart; render(); const el = $('#pmSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } });
    $('#pmPeriod')?.addEventListener('change', render);
    $('#woSearch')?.addEventListener('input', () => { const pos = $('#woSearch').selectionStart; render(); const el = $('#woSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } });
    $('#woStatus')?.addEventListener('change', render);
    $('#assetSearch')?.addEventListener('input', () => { const pos = $('#assetSearch').selectionStart; render(); const el = $('#assetSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } });
    $('#classFilter')?.addEventListener('change', render);
    $('#critFilter')?.addEventListener('change', render);
    $('#histSearch')?.addEventListener('input', () => { const pos = $('#histSearch').selectionStart; render(); const el = $('#histSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } });
    $('#histType')?.addEventListener('change', render);
  }

  // Global navigation & topbar bindings
  $$('#mainNav .nav-item').forEach(btn => btn.onclick = () => {
    view = btn.dataset.view;
    $$('#mainNav .nav-item').forEach(x => x.classList.toggle('active', x.dataset.view === view));
    $('#sidebar')?.classList.remove('open');
    render();
  });

  $('#openMenu').onclick = () => $('#sidebar').classList.add('open');
  $('#closeMenu').onclick = () => $('#sidebar').classList.remove('open');
  $('#quickAdd').onclick = () => openWOForm({});
  $('#quickDiBtn').onclick = () => openDIForm({});
  $('#quickQrBtn').onclick = () => openQRModal();
  $('#userChip').onclick = () => modal('Profil utilisateur', `<div class="form-field"><label>Nom affiché</label><input id="uNameInp" value="${esc(db.settings.user)}"></div>`, () => { const v = $('#uNameInp').value.trim(); if (v) { db.settings.user = v; save(); render(); } });

  loadFilters(); applyHash();
  document.addEventListener('keydown', e => {   // Ctrl+Z / Ctrl+Y sur le planning interactif
    if (view !== 'weekly' || (subTabs.weekly || 'interactive') !== 'interactive' || e.target.closest?.('input,textarea,select')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k === 'z') { e.preventDefault(); doUndo(); }
    else if ((e.ctrlKey || e.metaKey) && (k === 'y' || (e.shiftKey && k === 'z'))) { e.preventDefault(); doRedo(); }
  });
  window.GMAO_APP = { svgQR, techOptions, detectConflicts: typeof detectConflicts === 'function' ? detectConflicts : null, get db() { return db; } }; // crochet de test
  render();
})();
