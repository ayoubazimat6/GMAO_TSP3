# GMAO TSP3 — Spécification du Plan Weekly (v6)

## 1. Principes de conception (bonnes pratiques de planification)
Issus des pratiques courantes de planification/ordonnancement de la maintenance :
1. **Ne pas réécrire** : bibliothèque de tâches réutilisables → tâches fixes qui reviennent chaque semaine, **ajout rapide** (plusieurs jours/zones en une fois), **duplication**, équipements repris automatiquement depuis la sous-zone.
2. **Planifier = quoi/comment, ordonnancer = quand/qui** : chaque tâche porte zone, équipements, durée ; l'affectation nominative se fait ensuite (manuelle ou « Affecter auto »).
3. **Une tâche = un ou des techniciens précis**, jamais « toute l'équipe » par défaut ; charge équilibrée par technicien (alerte au-delà de 8 h/jour).
4. **Plan figé** après la réunion hebdomadaire : bouton *Verrouiller* ; toute modification ultérieure demande une confirmation (changement urgent).
5. **Document clair pour l'exécutant** : tâche, zone/sous-zone, équipements, durée, technicien, case à cocher et signature.

## 2. Postes et équipes
| Poste | Horaires | Capacité |
|---|---|---|
| **Normal** | Lun–Ven 08h–13h & 14h–17h · Sam 08h–12h · Dim repos | 8 h / 4 h / 0 h |
| **Poste 1** | 06h–14h | 8 h |
| **Poste 2** | 14h–22h | 8 h |
| **Poste 3** | 22h–06h | 8 h |

Rotation **3×8 avec 4 équipes : Shift 1, Shift 2, Shift 3, Shift 4** (3 de service + 1 au repos). Cycle par défaut 2-2-2-2 ; date de départ, cycle, décalages **et noms des équipes** modifiables (Paramètres). Le dimanche, les inspections sont assurées par les postes 1, 2 et 3.

## 3. Plan Weekly (écran)
- **Tableau Poste × Jour** : lignes = Normal, Poste 1, Poste 2, Poste 3 ; colonnes = Lun → Dim. Chaque cellule indique l'équipe en service, les techniciens de service (avec leur charge du jour), la charge/capacité, puis les tâches.
- **Chaque tâche** : nature (Préventif, Correctif, Routine, Inspection), area, sous-zones, équipements `TAG|TAG|…`, durée, LOTO, **technicien(s) affecté(s)**.
- **Techniciens flexibles** : on peut mélanger un technicien de poste et un technicien du jour dans la même tâche (bouton 👤). Pour une tâche fixe, l'affectation vaut pour la semaine affichée (les équipes tournent).
- **Outils** : ⚡ Ajout rapide, ＋ tâche par cellule, ⧉ Dupliquer, 👤 Affecter auto, 🔒 Verrouiller, glisser-déposer, filtres.

## 4. Plan imprimable (A4 paysage)
- **Logo unique en haut à gauche**, placé dans l'en-tête répété sur **chaque page** ; usine TSP3, semaine, référence, statut (brouillon / verrouillé), responsables **Ayyoub AZIMAT** et **Hamza LAHROUCH**.
- **Une ligne par tâche** : ☐ (à gauche) · N° · nature · tâche · area/sous-zone · équipements `TAG|TAG` · durée · **technicien(s)** · **signature du/des technicien(s)** (une ligne par technicien).
- Regroupement par jour puis par poste (équipe et personnel de service, charge). Option « un jour par page ».
- Synthèse de charge, cadre de remarques, visas des responsables.

## 5. Étalonnage
Ajouter, modifier, supprimer ; **tous les instruments de débit** (familles FE, FA, FT…) importés (17 instruments) ; import d'autres familles à la demande ; filtres (statut, famille, area, résultat, texte) ; **suppression de la sélection ou du résultat filtré** ; export CSV ; prochaine date calculée automatiquement (dernier + périodicité).

## 6. Référentiel
Sous-zone **Scrubber Granulation** (remplace « Scrubber 4 »), doublons supprimés, tous les équipements du scrubber de granulation rattachés. Réaffectation possible équipement par équipement, en masse, ou par sous-zone entière.

## 7. Points à confirmer
- **Vocabulaire** : j'ai retenu *Shift 1–4* pour les 4 équipes et *Poste 1–3* pour les horaires 06–14 / 14–22 / 22–06. Les noms d'équipes se changent dans Paramètres ; dites-moi si vous préférez l'inverse.
- Rotation et groupes de techniciens à renseigner (voir Paramètres).

---

## Addendum v7 → v7.2 (2026-12-14)

**Module Weekly = 3 onglets** : 🗓 Planning interactif (matrice, Ctrl+clic, undo/redo, « + » par cellule, conflits masquables), 🖨 Document imprimable, 📊 Vue consolidée (6 sources W/P/RN/RP/O/Z, 12 filtres, KPI, tri, groupement, timeline, CRUD en ligne, CSV, colonne TAG).

**Rôles** : A. AZIMAT et H. LAHROUCH = validateurs uniquement (non exécutants, `isExecutor`).

**Document imprimable** : titre/sous-titre éditables, QR (afficher/masquer), filigrane auto/aucun/personnalisé, 2 logos, masquage de lignes (par ligne, non imprimées) et de colonnes, masquage des OT, remarques, pied de page, orientation, format complet/résumé, instantané d'audit à l'impression.

**TAG équipements** : regroupés par genre (BC : … / PM : … / RE : …).

**Alertes** : double affectation / LOTO / surcharge / repos / habilitation ; masquables globalement ou par type.

**Listes DI / OT** : modifier, supprimer, sélection multiple, suppression du filtre.

**Tâches (v7.2)** : sous-zones par cases à cocher avec compteur d'équipements couverts ; tâches saisies une par ligne (format « English / Français »).

**Données** : localStorage `gmao_tsp3_v3`, export/import JSON complet ; `user_data.js` = données embarquées (appliquées seulement sur navigateur vierge).
