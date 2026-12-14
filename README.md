# GMAO TSP3 — Guide Fonctionnel & Mode Opératoire

Application web locale (100 % hors ligne, sans serveur requis), bilingue FR/EN, conçue pour la gestion de la maintenance **TSP3** (Électricité, Instrumentation, Automation et utilités).

Elle centralise le référentiel des **1 001 actifs** (`Equipments_TSP3.xlsx` + équipements utilitaires/infrastructures), les **418 lignes d'historique** (`Daily_Maintenance_Work_Report_TSP3.xlsx`), la structure du draft **Week 1** (`TSP3_Weekly_Maintenance_Plan_Week1.xlsm`) et les workflows du **Cahier des charges GMAO**.

---

## 1. Architecture & Interactions entre les modules

```text
+-----------------------+       +-------------------------+
|  Tâches & Périodicité |       | Plan Weekly (Lun - Sam) |
| (Quotidien, Hebdo,    |       | Zones + Blocs Récurrents|
|  Mensuel, Compteur h) |       | (Compresseur, SE, HVAC) |
+-----------+-----------+       +------------+------------+
            |                                |
            |   [⚡ Générer les OT semaine]  |
            +---------------+----------------+
                            v
               +-------------------------+       +-------------------------+
               |   Ordres de Travail     |<------| Demandes d'Intervention |
               |          (OT)           | 1-clic|          (DI)           |
               +------------+------------+       +------------+------------+
                            |                                 ^
        +-------------------+-------------------+             | Anomalie / Non fait
        v                   v                   v             |
+---------------+   +---------------+   +---------------+     |
| Verrou LOTO & |   | Sortie Stock  |   | Clôture OT    |     |
| Permis (HSE)  |   | & Coût (DH)   |   | Sympt/Cause/  |     |
+---------------+   +---------------+   | Remède        |     |
                                        +---------------+     |
                                                              |
+-----------------------+       +-------------------------+   |
|  Routines Quotidiennes|------>| Rondes & Checklists     |---+
|  NR01-NR07 & Shift 2/3|  +DI  | FR/EN (En marche/Arrêt) |
+-----------------------+       +-------------------------+
```

### Comment les modules interagissent entre eux

1. **Plan Weekly ↔ Équipements ↔ Rondes du jour**
   - Chaque bloc du **Plan Weekly** (ex. *Primary*, *Hopper area & Redlers 25–30*, *Zone Compresseur*) est lié dynamiquement aux équipements réels du référentiel par sous-zone et par motif de TAG.
   - L'écran **Rondes & Checklists → Ronde du jour** lit directement le Plan Weekly du jour sélectionné (`Lundi` à `Samedi`) pour afficher la liste exacte des équipements à inspecter.

2. **Plan Weekly + Tâches & Périodicité → Ordres de Travail (OT)**
   - **Tâches & Périodicité** gère les fréquences *Quotidienne*, *Hebdomadaire*, *Mensuelle*, *Trimestrielle*, *Annuelle*, *Par compteur (heures de marche)* et *Conditionnelle*.
   - Cliquer sur **`⚡ Générer les OT semaine`** crée automatiquement :
     - les **OT** correspondant à chaque bloc actif du Plan Weekly pour les dates du Lundi au Samedi ;
     - les **OT** des tâches périodiques (mensuelles, annuelles, compteurs) arrivant à échéance ou en retard, sans créer de doublons.

3. **Routines Quotidiennes (`NR01–NR07` / `Shift 2 & 3`) & Checklists → Demandes d'Intervention (DI)**
   - Sur **Routine Quotidienne** ou **Équipes Postées**, toute anomalie constatée permet de cliquer sur **`＋ DI`** pour ouvrir une demande pré-remplie.
   - Sur **Rondes & Checklists**, toute étape cochée **`✕ Non fait`** ou toute mesure dépassant le seuil d'alarme génère automatiquement une **DI** liée à l'équipement à l'enregistrement.

4. **DI → OT Correctif → LOTO, Stock & Clôture**
   - Une **DI** validée (`✓ Valider → OT`) se transforme en **OT Correctif** (`À planifier / To schedule`).
   - L'OT passe ensuite dans le workflow (`Planifié` → `Libéré` → `En cours` → `Terminé` → `Clôturé`), avec :
     - **Blocage sécurité LOTO/Permis** avant démarrage ;
     - **Déduction automatique du stock** lors de la sortie d'une pièce et calcul automatique du coût ;
     - **Codes défaillance obligatoires** (`Symptôme`, `Cause`, `Remède`) à la clôture d'un correctif.

---

## 2. Mode Opératoire de l'application (Pas à pas)

### Étape 0 : Démarrage et choix du rôle
1. Ouvrir `index.html` dans **Edge** ou **Chrome** (aucune installation ni connexion Internet requise).
2. En bas de la barre latérale gauche, sélectionner votre **Rôle actif** (*Responsable maintenance*, *Planificateur*, *Chef d'équipe*, *Technicien*, *Opérateur / Exploitation*, *Magasinier*, *HSE*).
3. Consulter le **Tableau de bord** pour visualiser :
   - le nombre d'actifs (équipements + instruments), le taux de réalisation du plan, les DI ouvertes, les tâches périodiques en retard et les alertes stock/périmètre ;
   - les barres d'**équilibrage de charge (Lundi – Samedi)** par rapport à la capacité journalière (par défaut `8 h/jour`).

---

### Étape 1 : Organiser et ajuster le Plan Weekly (Planificateur / Chef d'équipe)
1. Aller dans **`Plan Weekly & Routines`**.
2. Choisir la date de début de semaine (**`Semaine du / Week start`**).
3. Vérifier la matrice **Lundi – Samedi** :
   - **Lundi** : Burner (Instrum/Électr), Zone Granulation, Zone Conditionneur, HP7, Zone Compresseur, Salle électrique Granulation, HVAC Granulation.
   - **Mardi** : Primary (moteurs crible, vibrator, PL, molino, convoyeur, instrument, caméra, sectionneur, AU, AU câble), Hopper area & Redlers 25–30, Zone Compresseur, Salle électrique Stabilizer, HVAC Stabilizer.
   - **Mercredi** : OSBL, Zone Compresseur, Salle électrique Solubilization, HVAC Solubilization.
   - **Jeudi** : Stabilizer, Zone Compresseur, Salle électrique Granulation, HVAC Granulation.
   - **Vendredi** : Secondary (moteurs crible, molino, convoyeur, instrument, caméra, sectionneur, AU, AU câble), Filtres & FAN, Zone Compresseur, Salle électrique Stabilizer, HVAC Stabilizer.
   - **Samedi** : Solubilization All, Zone Compresseur, Salle électrique Solubilization, HVAC Solubilization.
4. **Modifier le planning de façon flexible** :
   - **Déplacer un bloc d'un jour à l'autre** : glisser-déposer la carte dans la colonne cible, ou cliquer sur **`◀`** / **`▶`**.
   - **Éditer un bloc (`✎`)** : modifier le titre, le jour, le type (*Rotation de zone* ou *Tâche récurrente*), l'area, la durée (h), l'équipe, la périodicité, les sous-zones, le filtre TAG (regex) et le périmètre de contrôle.
   - **Voir les équipements liés (`▦ N`)** : afficher la liste des équipements couverts par le bloc et lancer directement une checklist ou une DI.
   - **Ajouter un bloc** : cliquer sur **`＋ Ajouter un bloc / zone`**.
   - **Comparer / charger le draft Excel** : sélectionner `Draft Excel Week 1 (W01–W15)` dans le menu *Modèle / Preset* et cliquer sur **`Charger modèle`**.
5. **Générer les OT de la semaine** :
   - Cliquer sur **`⚡ Générer les OT semaine`**.
   - Consulter l'onglet **`OT générés de la semaine`** ou exporter avec **`Exporter CSV`** / **`Imprimer`**.

---

### Étape 2 : Gérer les Tâches & Périodicités
1. Aller dans **`Tâches & Périodicité`**.
2. Filtrer par recherche ou par périodicité (*Quotidienne*, *Hebdomadaire*, *Mensuelle*, *Trimestrielle*, *Annuelle*, *Compteur (heures)*, *Conditionnelle*).
3. Surveiller les badges d'échéance :
   - **Rouge (`En retard`)** : échéance dépassée (ou compteur d'heures dépassé).
   - **Orange (`Bientôt`)** : échéance dans les 7 prochains jours.
4. Actions possibles :
   - **`✓ Fait`** : enregistre l'exécution à la date du jour et recalcule automatiquement la prochaine échéance.
   - **`＋ OT`** : crée immédiatement un Ordre de Travail préventif pour cette tâche.
   - **`✎`** : modifier la périodicité, le seuil d'heures ou les scopes.
   - **`＋ Nouvelle tâche périodique`** : créer un nouveau plan préventif.

---

### Étape 3 : Exécuter les Routines Quotidiennes et Postées (`Daily` & `Shift`)
1. Dans **`Plan Weekly & Routines`**, ouvrir l'onglet **`Routine Quotidienne (NR01–NR07)`** :
   - Pour chaque tâche (`NR01` Compresseurs 1–3, `NR02` HVAC-AC 1–6, `NR03` Salles électriques/MCC/VFD, `NR04` Moteurs zone du jour, `NR05` Capteurs/Vannes/SCADA, `NR06` Tersus/DISOBOX, `NR07` Coordination production), cliquer sur le bouton du jour (`Lun`–`Sam`) pour basculer entre `Open` → `OK` → `Anomalie` → `N/A`.
   - En cas d'anomalie, cliquer sur **`＋ DI`** sur la ligne concernée.
2. Ouvrir l'onglet **`Équipes Postées (Shift 2 & 3)`** :
   - Suivre les 7 points de quart (Passation, Éclairage, HVAC salles élec, Lubrification DR1/DR2/CL1/CL2, Support démarrage, Dépannage, Contrôle LOTO).
   - Saisir le nom / remarque dans le champ texte et basculer le statut.
3. Ouvrir l'onglet **`Registre Zones & Overlaps`** pour valider ou rouvrir les points à clarifier (*Hopper 7*, *Scrubber 3*, *FAN 1–16*, *BC56*, *BC10/12*, *DR2/CL2*).

---

### Étape 4 : Effectuer une Ronde & Saisir une Checklist FR/EN
1. Aller dans **`Rondes & Checklists`**.
2. Choisir le jour dans **`Jour de ronde`** (*Lundi* à *Samedi*) pour afficher les zones et équipements du jour.
3. Cliquer sur **`☑ Checklist`** sur un équipement (ou utiliser **`⊞ QR`** dans la barre supérieure pour rechercher/scanner un TAG).
4. Dans la fenêtre de saisie :
   - Choisir le **Modèle de checklist** (*Moteur*, *VFD*, *Sectionneur/AU*, *Instrument & Caméra*, *Compresseur*, *Salle électrique BT*, *Salle électrique MT*, *HVAC*).
   - Choisir l'état : **`En marche`** ou **`À l'arrêt (LOTO obligatoire)`**.
   - Choisir la langue d'affichage : **`FR + EN`**, **`Français`** ou **`English`**.
   - Pour chaque point, appuyer sur **`✓ Fait`**, **`✕ Non fait`** ou **`N/A`**, saisir la valeur mesurée (°C, %, etc.) et les remarques.
   - *Sécurité* : en mode **À l'arrêt**, les étapes marquées **Sécurité obligatoire** doivent être validées `✓ Fait` pour pouvoir signer la checklist.
   - Laisser cochée l'option de création automatique de DI si vous souhaitez transformer chaque anomalie en DI.
5. Cliquer sur **`Signer & Enregistrer Checklist`**.

---

### Étape 5 : Traiter une Demande d'Intervention (DI) et un Ordre de Travail (OT)
1. **Créer une DI (< 1 min)** :
   - Cliquer sur **`＋ DI`** (barre supérieure) ou dans **`DI & Ordres de travail → Demandes d'intervention DI`**.
   - Saisir le TAG équipement, l'urgence, la description et éventuellement joindre une photo.
   - Si une DI est déjà ouverte sur le même équipement, une alerte de doublon s'affiche.
2. **Valider ou Rejeter une DI (Planificateur / Chef d'équipe)** :
   - Dans l'onglet **`Demandes d'intervention DI`**, cliquer sur **`✓ Valider → OT`** pour générer un OT correctif, ou **`✕ Rejeter`** en indiquant le motif.
3. **Exécuter et clôturer un OT (`Ordres de travail`)** :
   - Basculer entre la vue **`Liste`** et la vue **`Kanban`**.
   - Ouvrir un OT :
     - Si **`LOTO requis = Oui`**, cocher **`LOTO validé`** et **`Permis validé`** (validation HSE) avant de passer le statut à `Libéré / Released` ou `En cours / In progress`.
     - Pour consommer une pièce du magasin, sélectionner l'article et la quantité dans **`Sortir pièce du stock`** : le stock est déduit et le coût de l'OT est recalculé automatiquement.
     - Pour clôturer (`Clôturé / Closed`) un OT **Correctif**, sélectionner obligatoirement **Symptôme**, **Cause** et **Remède**.
   - Enregistrer l'OT.

---

### Étape 6 : Consulter et enrichir les Équipements & Composants
1. Aller dans **`Équipements & Composants`**.
2. Utiliser l'**Arbre TSP3** à gauche (`GRA`, `SOL`, `STA`, `OSBL`, `SITE` → Sous-zones) ou les filtres de recherche (TAG, MP2, désignation, classe, criticité A/B/C).
3. Cliquer sur **`Fiche & QR`** sur un équipement pour :
   - consulter/imprimer son **QR code** et lancer directement une Checklist ou une DI ;
   - modifier ses caractéristiques (criticité, état, puissance, compteur d'heures) ;
   - ajouter des **composants** (`Moteur`, `Sectionneur`, `AU`, `AU câble`, `Caméra`, `Instrument`, `VFD`) ;
   - consulter son historique d'OT et de rapports journaliers.
4. Cliquer sur **`⧉`** pour dupliquer un équipement existant ou **`＋ Ajouter équipement`** pour en créer un nouveau.

---

### Étape 7 : Gérer le Magasin, la Sécurité HSE, l'Étalonnage et les KPI
- **`Magasin, HSE & Étalonnage`** :
  - *Magasin* : suivre les quantités vs stock mini/maxi, effectuer des entrées/sorties (`+ Entrée` / `- Sortie`), créer un article (`＋ Nouvel article`).
  - *Sécurité* : suivre les habilitations des intervenants (alerte expiration < 45 jours) et le registre des consignations LOTO actives (`＋ Nouveau LOTO` / `Déconsigner`).
  - *Étalonnage* : suivre le registre métrologique des instruments et saisir les nouveaux étalonnages (`＋ Saisir étalonnage`).
- **`Historique & KPI`** :
  - Consulter le ratio Préventif/Correctif, le MTTR estimé, le coût cumulé des OT, les 418 lignes d'historique terrain et le journal d'audit complet.

---

### Étape 8 : Sauvegarde & Restauration des données
Toutes vos saisies sont enregistrées dans le navigateur (`localStorage`, clé `gmao_tsp3_v3`).
- Aller dans **`Paramètres / Settings`** → **`Exporter sauvegarde JSON`** régulièrement pour conserver un fichier de sauvegarde sur votre ordinateur.
- Utiliser **`Importer JSON`** pour restaurer une sauvegarde sur le même poste ou sur un autre PC/tablette.
- Utiliser **`Réinitialiser GMAO`** uniquement pour revenir aux données d'origine intégrées.


---

## 9. Nouveautés v4

### Areas & Sous-zones modifiables
- **Fiche équipement** : Area et Sous-zone sont des listes déroulantes ; choisir **« ＋ Nouvelle area… »** ou **« ＋ Nouvelle sous-zone… »** pour créer, ou sélectionner une area/sous-zone existante.
- **Équipements & Composants → ⚙ Areas & Sous-zones** (ou Paramètres) : créer, renommer (nom et code), déplacer/fusionner ou supprimer (avec réaffectation obligatoire) areas et sous-zones. Tout est propagé aux équipements, blocs du Plan Weekly, tâches périodiques et registre des zones.
- **Affectation en masse** : cocher des équipements dans la liste puis **⇄ Affecter la sélection**.

### Brosses CA (G_CA_BC*)
Supprimées du référentiel (`data.js`, `build_data.py`) et de toute sauvegarde déjà présente dans le navigateur (migration automatique au chargement ; bouton **Nettoyer maintenant** dans Paramètres).

### Désignations FR / EN
Plus d'espagnol : tous les libellés sont au format `Français / English` (migration automatique + bouton de nettoyage).

### Courant nominal
Colonne **In (A)** dans la liste, champs **Tension** et **Courant nominal** dans la fiche (valeur de plaque signalétique, ou calcul automatique si vide) et In éditable par composant moteur.

### Filtres Weekly & Routines
Barre de filtres sur chaque onglet : recherche texte + critères (jour, statut de planification *Non planifié / Planifié / En cours / Réalisé*, area, type, équipe, technicien, LOTO, actif, statut, quart…).

### Équipes & techniciens (Paramètres)
Ajouter / renommer / supprimer les équipes (propagation aux blocs, OT, équipements, techniciens) et ajouter / modifier / supprimer les techniciens (équipe, métier, area, taux, habilitations). Un technicien peut être assigné à un bloc weekly et à un OT.


## 10. Nouveautés v5 — Plan Weekly Lun–Dim, postes & page imprimable
Voir **SPECIFICATION_PLAN_WEEKLY.md** pour la spécification complète.

- **7 jours × 4 postes** : Normal (Lun–Ven 08h–13h/14h–17h, Sam 08h–12h), Shift 1 (06h–14h), Shift 2 (14h–22h), Shift 3 (22h–06h). Dimanche = inspections assurées par les shifts.
- **Rotation 4 équipes / 3 postes** réglable dans *Paramètres → Postes & rotation* ; chaque technicien reçoit un *groupe de poste* (Normal / Équipe A–D).
- **Chaque tâche** affiche nature (Préventif / Correctif / Routine / Inspection), area, sous-zones, **équipements `TAG|TAG|…`**, charge, techniciens du poste + noms ajoutés.
- **＋ Tâche corrective** : tâche ponctuelle pour la semaine affichée ; les tâches fixes reviennent chaque semaine.
- Déplacement par glisser-déposer entre jours **et** postes (◀ ▶ jour, ▲ ▼ poste).
- Onglet **🖨 Plan hebdomadaire imprimable** (A4 paysage) : logo, TSP3, responsables Ayyoub AZIMAT & Hamza LAHROUCH, tableaux par jour et poste, synthèse de charge, visas.


## 11. Nouveautés v6 — Plan Poste × Jour, affectation nominative, impression, étalonnage
Voir **SPECIFICATION_PLAN_WEEKLY.md**.

- **Tableau Poste × Jour** (Normal, Poste 1, 2, 3 × Lun–Dim) avec techniciens de service et charge par technicien.
- **Équipes de rotation renommées Shift 1–4** (modifiable) ; horaires = Poste 1 (06–14), Poste 2 (14–22), Poste 3 (22–06).
- **Technicien(s) précis par tâche**, mélange possible poste + jour ; ⚡ Ajout rapide, ⧉ Dupliquer, 👤 Affecter auto, 🔒 Verrouiller le plan.
- **Impression A4 paysage** : logo unique en haut à gauche répété sur chaque page, ☐ à gauche de chaque tâche, colonne technicien(s) et signature.
- **Étalonnage** : ajout / édition / suppression, import des instruments de débit, filtres, suppression du résultat filtré, export CSV.
- **Scrubber Granulation** remplace « Scrubber 4 » (doublons supprimés).


## 12. Nouveautés v7 — 3 onglets Weekly, vue consolidée, rôles, export/import
Voir l'en-tête de `app.js` (sections B à F).

- **Weekly = 3 onglets** : 🗓 Planning interactif · 🖨 Document imprimable · 📊 Vue consolidée (les anciens onglets OT / routines / registre y sont fusionnés).
- **Vue consolidée** : 6 sources (W, P, R-Normal, R-Poste, O, Z), 12 filtres, KPI, tri, regroupement, timeline, CRUD en ligne, CSV, impression filtrée.
- **Responsables** (A. AZIMAT, H. LAHROUCH) = valideurs uniquement ; ils n'apparaissent plus comme exécutants.
- **Export / Import JSON complet** dans Paramètres ; `user_data.js` embarque vos techniciens et tâches (navigateur neuf) — sinon utiliser « Intégrer techniciens & tâches embarqués » ou Importer.
- **QR code** : encode l'adresse de la page ; hébergez l'application à une adresse stable pour qu'il soit scannable depuis un téléphone.
- Fichiers à déployer ensemble : `index.html, styles.css, data.js, seed_data.js, user_data.js, qrcode.js, app.js`.

## 13. Nouveautés v7.1
- **TAG classés par genre** (`BC : G_BC_38|… ; PM : G_PM_15|… ; RE : …`) partout (plan, impression, vue consolidée, CSV) + colonne « TAG équipements » dans la vue consolidée.
- **🔔 Alertes** : masquer toutes les alertes de conflit, ou seulement un type (✕ sur chaque alerte).
- **OT / DI** : modifier et supprimer chaque ligne ; OT : sélection multiple, suppression de la sélection ou du résultat filtré.
- **Document imprimable** : titre / sous-titre, QR masquable, filigrane (auto / aucun / texte libre), 2ᵉ logo + taille, bloc responsables et bloc semaine masquables, note de bas de page, texte de remarques, **colonnes masquables**, **lignes masquables (🙈 / ↺)**, modification (✎) et suppression d'OT (🗑) directement dans le plan, option « ne pas imprimer les OT hors plan ».

## 14. v7.2 — Sous-zones en cases à cocher
Dans « Modifier le bloc Weekly », les sous-zones se cochent / décochent (comme les techniciens), avec compteur d’équipements couverts, liste selon l’area choisie, option « toutes les areas » et saisie d’une sous-zone hors liste. Les tâches se saisissent une par ligne.

## 15. v7.3 — Sous-zones strictes
Les équipements d'un bloc = TAG explicites ∪ filtre TAG (regex) ∪ sous-zones cochées. Si un filtre TAG existait, décocher une sous-zone ne réduisait donc pas la liste. Nouvelle case **« Limiter strictement aux sous-zones cochées »** (cochée par défaut) : le filtre TAG est ignoré et seules les sous-zones cochées (+ TAG explicites) sont couvertes. Le compteur « N équipements couverts » se met à jour en direct. La carte du planning affiche maintenant les sous-zones du bloc (et non celles des équipements trouvés).

## 16. v7.3 — Largeur des colonnes du document imprimable
Options d'impression → « Largeur des colonnes (%) » : un champ par colonne visible (Tâche, Équipements, Technicien(s)…). Les valeurs sont relatives : le total est ramené automatiquement à 100 %, donc augmenter une colonne réduit les autres. « ↺ Largeurs par défaut » réinitialise. Réglage enregistré (`printOpts.colW`), sauvegardé dans l'export JSON. Les colonnes masquées ne comptent pas dans le total.
