/**
 * America Cryo — Bot Commercial GHL
 * Serveur Node.js complet
 * Modules : Analyse Appel, Follow-up Auto, Tâches Auto, Résumé Échanges
 *
 * Installation : npm install express @anthropic-ai/sdk node-fetch dotenv
 * Démarrage   : node index.js
 */

require('dotenv').config();
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
app.use(express.json());

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const GHL_API_KEY = process.env.GHL_API_KEY;
const GHL_BASE_URL = 'https://rest.gohighlevel.com/v1';

// ============================================================
// SCRIPT DE VENTE AMERICA CRYO (référence pour l'analyse IA)
// ============================================================
const AMERICA_CRYO_SCRIPT = `
ÉTAPE 0 — ACCROCHE INITIALE
- "Hey, is this [Name]?" / "Hey [Name], just Dane from America Cryo. Looks like you booked in a call?"

ÉTAPE 1 — OBJECTIF DE L'APPEL
- Plonger directement : "did you know what you were looking for specifically or how can I help?"
- Cadrer les questions : "I'll just have a couple basic questions here and there just make sure that we stay on track... sound okay?"

ÉTAPE 2 — CONTEXTE DU LEAD & EXPLORATION
Selon la source du lead :
  • Vu une pub → "What was it about the ad specifically that motivated you to jump on a call?"
  • A un business → Type de business? Ancienneté? Est-ce qu'il apprécie encore?
    - Si OUI : Qu'est-ce qui le pousse à chercher autre chose? Depuis combien de temps? Qu'est-ce qui l'a empêché de tout changer?
    - Si NON : Qu'est-ce qu'il aime quand même? Qu'est-ce qui ne fonctionne plus?
  • Veut ajouter un service → "Why not just double down on what you're already doing?"

ÉTAPE 3 — DÉCOUVERTE DU PROBLÈME
- Répéter leurs propres mots (mirroring)
- "How long has that been going on?"
- "What are you noticing in your current setup that has you exploring other revenue streams?"

ÉTAPE 4 — QUESTIONS DE SITUATION
- "Before talking with me, have you been looking at modalities to solve this problem?"
- "What would be your ideal criteria for bringing in another modality?"
- Exemples de critères : mobilité du dispositif, revenu mensuel cible

ÉTAPE 5 — ÉCART DE REVENU (REVENUE GAP)
- "Why is that so important to you NOW?"
- "Where do you wanna be ideally, say 3-6 months down the road?"
- "Where are you now?"
- Formuler l'écart : "So ideal revenue = X and you're currently at Y"
- Transition vers l'offre : "Based on what you told me, what we are doing might actually work for you..."

ÉTAPE 6 — PRÉSENTATION DE L'OFFRE (3 PILIERS)
Prix global : $8,499
  • PILIER 1 — Le dispositif Subzero + accessoires + formation en ligne + certification
  • PILIER 2 — Coaching 1-on-1 + game plan personnalisé + objectifs garantis
  • PILIER 3 — Assets marketing personnalisés (reels, TikToks, brochures, flyers, bannières)
  • BONUS — Garantie $15K/mois de revenus additionnels + formation 1-on-1 jusqu'à atteinte
  • OPTION — Sessions de groupe hebdomadaires (masterclasses cryo privées)

ÉTAPE 7 — CLOSING
- "Does any of that feel as if it might be what you're looking for?"
- "What stands out to you personally the most though?"
- "Do you feel like now is the time to put a line in the sand?"
- Gestion des objections :
  • "Let me think about it" → "Off the record, do you feel like this CAN get you to where you wanna go?"
  • Conjoint/e → Proposer un call à 3 avec le conjoint
  • "Send me info" → Rebooker un call après envoi
  • Argent → "Money aside, if you did have the funds, do you feel this would work?"
    → Proposer paiement fractionné ou carte de crédit

ÉTAPE 8 — OPTIONS DE PAIEMENT
  • Carte de crédit (prix plein) : "9 out of 10 clients throw it onto a credit card"
  • Lease-to-own : $4,499 down + $333/mois pendant 12 mois

ÉTAPE 9 — RÉCAPITULATIF FINAL
- "Based on everything we've talked about... do you feel like this is the right next step?"
- "If nothing changes, nothing changes, right?"
- "Let's lock it in and get your onboarding booked... Want to go ahead and lock in your spot?"
`;

const SYSTEM_PROMPT_COACH = `Tu es un coach commercial senior spécialisé dans la vente de dispositifs de cryothérapie pour America Cryo. Tu analyses des transcriptions d'appels de vente et fournis des feedbacks précis, concrets et actionnables. Tu connais parfaitement le script de vente America Cryo et identifies chaque écart, opportunité manquée, et moment fort. Ton ton est direct, bienveillant, orienté résultats. Tu réponds toujours en français.`;

// ============================================================
// UTILITAIRES GHL API
// ============================================================

async function ghlRequest(method, path, body = null) {
  const options = {
    method,
    headers: {
      'Authorization': `Bearer ${GHL_API_KEY}`,
      'Content-Type': 'application/json',
    },
  };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(`${GHL_BASE_URL}${path}`, options);
  if (!response.ok) {
    const err = await response.text();
    throw new Error(`GHL API error ${response.status}: ${err}`);
  }
  return response.json();
}

async function addNoteToContact(contactId, noteText) {
  return ghlRequest('POST', `/contacts/${contactId}/notes`, { body: noteText });
}

async function createTask(contactId, title, description, hoursFromNow = 2) {
  const dueDate = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
  return ghlRequest('POST', `/contacts/${contactId}/tasks`, {
    title,
    body: description,
    dueDate,
    completed: false,
  });
}

async function addTagToContact(contactId, tag) {
  return ghlRequest('PUT', `/contacts/${contactId}`, { tags: [tag] });
}

async function updateContactField(contactId, customFields) {
  return ghlRequest('PUT', `/contacts/${contactId}`, { customField: customFields });
}

// ============================================================
// MODULE 4 — ANALYSE D'APPEL
// POST /webhook/analyze-call
// Payload GHL : { contact_id, contact_name, transcription }
// ============================================================

app.post('/webhook/analyze-call', async (req, res) => {
  const { contact_id, contact_name, transcription } = req.body;

  if (!contact_id || !transcription) {
    return res.status(400).json({ error: 'contact_id et transcription requis' });
  }

  console.log(`[Analyse Appel] Contact: ${contact_name} (${contact_id})`);

  try {
    const userPrompt = `
Analyse cet appel de vente America Cryo en te basant sur le script officiel ci-dessous.

════════════════════════════════
SCRIPT DE VENTE AMERICA CRYO
════════════════════════════════
${AMERICA_CRYO_SCRIPT}

════════════════════════════════
TRANSCRIPTION DE L'APPEL
════════════════════════════════
${transcription}

════════════════════════════════
ANALYSE DEMANDÉE
════════════════════════════════

Génère une analyse complète en 5 sections :

## 1. PROFIL CLIENT
- Nom du prospect : (extrait)
- Type de business actuel :
- Profil psychologique : Rationnel / Émotionnel / Analytique / Expressif (justifie)
- Niveau d'urgence : X/10 (explique)
- Points de douleur principaux :
- Signaux d'achat détectés :
- Objections soulevées :
- Écart de revenu : Actuel → Cible → Gap

## 2. SCORE D'ALIGNEMENT AVEC LE SCRIPT : X/100
Évalue chaque étape du script (✅ respectée / ⚠️ partielle / ❌ manquée) :
| Étape | Statut | Commentaire |
|---|---|---|
| Accroche initiale | | |
| Objectif de l'appel cadré | | |
| Exploration contexte lead | | |
| Découverte problème (mirroring) | | |
| Questions de situation | | |
| Écart de revenu identifié | | |
| Transition vers l'offre | | |
| Présentation des 3 piliers | | |
| Bonus $15K mentionné | | |
| Closing tenté | | |
| Objections gérées | | |
| Options de paiement proposées | | |

Étapes manquées ou bâclées :
Moments forts de l'appel :

## 3. MÉTRIQUES DE L'APPEL
- Ratio de parole : Commercial X% / Client Y% (idéal : client 60-70%)
- Questions ouvertes posées : (nombre + liste des meilleures)
- Mirroring utilisé : Oui/Non (exemples)
- Urgence créée : Oui/Non (comment?)

## 4. RECOMMANDATIONS IMMÉDIATES
Pour le prochain contact :
- Argument principal :
- Objection à anticiper :
- Question à poser en priorité :

Pour le commercial (coaching) :
- 1 point à corriger en priorité :
- 1 chose à absolument reproduire :
- Reformulation suggérée :

## 5. PROCHAINE ÉTAPE
- Action immédiate :
- Stage pipeline suggéré : Nouveau lead / Découverte faite / Offre présentée / Négociation / Gagné / Perdu
- Probabilité de closing estimée : X% (justification)
- Frein principal à lever :
    `;

    const response = await anthropic.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 3000,
      system: SYSTEM_PROMPT_COACH,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const analysis = response.content[0].text;
    const timestamp = new Date().toLocaleString('fr-FR', { timeZone: 'America/New_York' });

    // Enregistrer la note dans GHL
    await addNoteToContact(
      contact_id,
      `📊 ANALYSE APPEL IA — ${timestamp}\n\n${analysis}`
    );

    // Extraire le score (cherche "X/100" dans le texte)
    const scoreMatch = analysis.match(/SCORE[^:]*:\s*(\d+)\/100/i);
    const score = scoreMatch ? parseInt(scoreMatch[1]) : null;

    // Extraire le stage pipeline suggéré
    const stageMatch = analysis.match(/Stage pipeline suggéré\s*:\s*([^\n]+)/i);
    const suggestedStage = stageMatch ? stageMatch[1].trim() : null;

    // Mettre à jour les custom fields GHL
    const customFields = {};
    if (score !== null) customFields['score_script'] = score.toString();
    customFields['derniere_analyse_appel'] = new Date().toISOString().split('T')[0];

    if (Object.keys(customFields).length > 0) {
      await updateContactField(contact_id, customFields);
    }

    console.log(`[Analyse Appel] ✅ Terminé — Score: ${score}/100 | Stage suggéré: ${suggestedStage}`);

    return res.json({
      success: true,
      contact_id,
      score,
      suggested_stage: suggestedStage,
      analysis_preview: analysis.substring(0, 300) + '...',
    });

  } catch (error) {
    console.error('[Analyse Appel] Erreur:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================
// MODULE 1 — RÉSUMÉ DES ÉCHANGES CLIENT
// POST /webhook/summarize-contact
// Payload GHL : { contact_id, contact_name, contact_email, pipeline_stage, conversation_history }
// ============================================================

app.post('/webhook/summarize-contact', async (req, res) => {
  const { contact_id, contact_name, contact_email, pipeline_stage, conversation_history } = req.body;

  if (!contact_id) {
    return res.status(400).json({ error: 'contact_id requis' });
  }

  console.log(`[Résumé Échanges] Contact: ${contact_name} (${contact_id})`);

  try {
    const userPrompt = `
Voici l'historique des échanges avec un prospect America Cryo.

NOM : ${contact_name}
EMAIL : ${contact_email || 'Non renseigné'}
STAGE PIPELINE : ${pipeline_stage || 'Non renseigné'}

HISTORIQUE DES ÉCHANGES :
${conversation_history || 'Aucun historique disponible'}

Génère un résumé structuré comprenant :

## RÉSUMÉ DES ÉCHANGES — ${contact_name}

**Contexte de la relation :**
(Depuis quand, fréquence des contacts, canaux utilisés)

**Sujets abordés et décisions prises :**
(Points clés discutés, engagements pris de part et d'autre)

**Niveau d'intérêt actuel :** 🔥 Chaud / 🟡 Tiède / ❄️ Froid
(Justification basée sur les échanges)

**Signaux positifs détectés :**
(Questions posées, intérêt manifesté, engagement)

**Points d'attention / signaux d'alarme :**
(Hésitations, objections non traitées, silence prolongé)

**Prochaine étape recommandée :**
(Action concrète à faire dans les 24-48h)

**Message de relance suggéré :**
(Draft court et personnalisé pour recontacter ce prospect)
    `;

    const response = await anthropic.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 1500,
      system: `Tu es un assistant commercial expert America Cryo. Tu analyses les échanges avec les prospects et fournis des résumés actionnables. Réponds en français.`,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const summary = response.content[0].text;
    const timestamp = new Date().toLocaleString('fr-FR', { timeZone: 'America/New_York' });

    await addNoteToContact(
      contact_id,
      `📝 RÉSUMÉ ÉCHANGES IA — ${timestamp}\n\n${summary}`
    );

    console.log(`[Résumé Échanges] ✅ Terminé pour ${contact_name}`);
    return res.json({ success: true, contact_id, summary_preview: summary.substring(0, 200) + '...' });

  } catch (error) {
    console.error('[Résumé Échanges] Erreur:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================
// MODULE 3 — TÂCHE AUTO CONTACT ENTRANT
// POST /webhook/inbound-contact
// Payload GHL : { contact_id, contact_name, channel, message_preview, assigned_to }
// ============================================================

app.post('/webhook/inbound-contact', async (req, res) => {
  const { contact_id, contact_name, channel, message_preview, assigned_to } = req.body;

  if (!contact_id) {
    return res.status(400).json({ error: 'contact_id requis' });
  }

  console.log(`[Contact Entrant] ${contact_name} via ${channel}`);

  try {
    // Créer la tâche immédiatement
    await createTask(
      contact_id,
      `📥 Répondre à ${contact_name} — ${channel}`,
      `Message reçu :\n"${message_preview || 'Voir la conversation GHL'}"\n\nCanal : ${channel}\nReçu le : ${new Date().toLocaleString('fr-FR')}`,
      2 // délai 2 heures
    );

    // Ajouter le tag d'attente
    await addTagToContact(contact_id, 'EN_ATTENTE_REPONSE');

    console.log(`[Contact Entrant] ✅ Tâche créée pour ${contact_name}`);
    return res.json({ success: true, contact_id, task_created: true });

  } catch (error) {
    console.error('[Contact Entrant] Erreur:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================
// MODULE 2 — FOLLOW-UP AUTO 24H (vérification + tâche)
// POST /webhook/followup-check
// Payload GHL : { contact_id, contact_name, channel, last_inbound_date, has_outbound_response }
// Note : GHL Workflow appelle ce webhook après 24h d'attente
// ============================================================

app.post('/webhook/followup-check', async (req, res) => {
  const { contact_id, contact_name, channel, last_inbound_date, has_outbound_response } = req.body;

  if (!contact_id) {
    return res.status(400).json({ error: 'contact_id requis' });
  }

  // Si GHL a déjà détecté une réponse sortante, ne rien faire
  if (has_outbound_response === true || has_outbound_response === 'true') {
    console.log(`[Follow-up] ${contact_name} a déjà reçu une réponse. Rien à faire.`);
    return res.json({ success: true, action: 'none', reason: 'outbound_response_detected' });
  }

  console.log(`[Follow-up] Aucune réponse 24h pour ${contact_name}. Création tâche d'alerte.`);

  try {
    await createTask(
      contact_id,
      `⚠️ FOLLOW-UP URGENT — ${contact_name} attend depuis 24h`,
      `Le client a contacté via ${channel} il y a plus de 24 heures sans réponse de notre équipe.\n\nDate du contact initial : ${last_inbound_date || 'Non précisée'}\n\nAction requise : Reprendre contact MAINTENANT.`,
      0 // immédiatement
    );

    await addTagToContact(contact_id, 'FOLLOW_UP_URGENT');

    console.log(`[Follow-up] ✅ Alerte créée pour ${contact_name}`);
    return res.json({ success: true, action: 'task_created', contact_id });

  } catch (error) {
    console.error('[Follow-up] Erreur:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================
// HEALTH CHECK
// ============================================================
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'America Cryo — Bot Commercial GHL',
    version: '1.0.0',
    endpoints: [
      'POST /webhook/analyze-call',
      'POST /webhook/summarize-contact',
      'POST /webhook/inbound-contact',
      'POST /webhook/followup-check',
    ],
  });
});

// ============================================================
// DÉMARRAGE
// ============================================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 America Cryo Bot démarré sur le port ${PORT}`);
  console.log(`   Endpoints disponibles :`);
  console.log(`   • POST /webhook/analyze-call`);
  console.log(`   • POST /webhook/summarize-contact`);
  console.log(`   • POST /webhook/inbound-contact`);
  console.log(`   • POST /webhook/followup-check`);
  console.log(`   • GET  /health\n`);
});
