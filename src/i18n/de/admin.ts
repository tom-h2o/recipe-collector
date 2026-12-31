/**
 * German for the admin dashboard (AdminPanel, AdminRecipeView, AdminUsage,
 * AdminFeedback, SystemCheck) and the release notes shown in "What's new".
 *
 * A key with a placeholder also works as a pattern for server messages
 * (translateMessage in ../index.ts), so short generic ones carry a ## note,
 * which no server text contains.
 */
const admin: Record<string, string> = {

  // Shared by the admin tabs
  'Request failed ({status})': 'Anfrage fehlgeschlagen ({status})',
  'Retry': 'Erneut versuchen',
  'Status': 'Status',
  'Model': 'Modell',
  'Reasoning': 'Reasoning',
  'AI calls': 'KI-Aufrufe',
  'Previous page': 'Vorherige Seite',
  'Next page': 'Nächste Seite',

  // AdminPanel
  '{from}–{to} of {total}': '{from}–{to} von {total}',
  'Failed to load admin stats': 'Admin-Statistiken konnten nicht geladen werden',
  'Failed to load users': 'Nutzer konnten nicht geladen werden',
  'Failed to load recipes': 'Rezepte konnten nicht geladen werden',
  'Failed to load logs': 'Das KI-Protokoll konnte nicht geladen werden',
  'Failed to load recipe': 'Rezept konnte nicht geladen werden',
  'Failed to delete user': 'Nutzer konnte nicht gelöscht werden',
  'Deleted {email}': '{email} gelöscht',
  'Regenerating tags…': 'Tags werden neu erstellt…',
  'Regenerating nutrition…': 'Nährwerte werden neu berechnet…',
  'Tags regenerated': 'Tags neu erstellt',
  'Nutrition regenerated': 'Nährwerte neu berechnet',
  'Failed to re-run tag': 'Tags konnten nicht neu erstellt werden',
  'Failed to re-run nutrition': 'Nährwerte konnten nicht neu berechnet werden',
  'Loading admin data…': 'Admin-Daten werden geladen…',
  'Admin data unavailable': 'Admin-Daten nicht verfügbar',
  'The dashboard could not be loaded.': 'Das Dashboard konnte nicht geladen werden.',
  'Overview': 'Übersicht',
  'Usage': 'Nutzung',
  'Feedback': 'Feedback',
  'Users': 'Nutzer',
  'AI Logs': 'KI-Protokoll',
  'System': 'System',
  'Admin Dashboard': 'Admin-Dashboard',
  'Refresh': 'Aktualisieren',
  'Admin sections': 'Admin-Bereiche',
  'Total users': 'Nutzer gesamt',
  'Total recipes': 'Rezepte gesamt',
  'AI calls total': 'KI-Aufrufe gesamt',
  'AI calls today': 'KI-Aufrufe heute',
  'AI calls this week': 'KI-Aufrufe diese Woche',
  'Model usage': 'Modellnutzung',
  'Joined': 'Beigetreten',
  'Last seen': 'Zuletzt gesehen',
  'Delete user': 'Nutzer löschen',
  "Search everyone's recipes by title…": 'Alle Rezepte nach Titel durchsuchen…',
  'Search recipes by title': 'Rezepte nach Titel durchsuchen',
  'Clear search': 'Suche leeren',
  "Show everyone's recipes": 'Rezepte aller anzeigen',
  'No recipes match.': 'Keine passenden Rezepte.',
  'No recipes yet.': 'Noch keine Rezepte.',
  'Favourite##marked': 'Favorit',
  'No account': 'Kein Konto',
  'Time': 'Zeit',
  'User': 'Nutzer',
  'Endpoint': 'Endpunkt',
  'Latency': 'Latenz',
  '{model} resolved to {version}': '{model} lief als {version}',
  'success##log status': 'Erfolg',
  'error##log status': 'Fehler',
  'Delete user?': 'Nutzer löschen?',
  'This will permanently delete <b>{email}</b> and all their recipes, meal plans, and settings.':
    '<b>{email}</b> wird endgültig gelöscht – mit allen Rezepten, Wochenplänen und Einstellungen.',
  'Deleting…': 'Löscht…',

  // AdminRecipeView
  'Close recipe': 'Rezept schließen',
  'Belongs to <b>{email}</b>': 'Gehört <b>{email}</b>',
  'Belongs to no account': 'Gehört zu keinem Konto',
  'added {date}': 'hinzugefügt am {date}',
  'Regenerating…': 'Wird neu erstellt…',
  'Regenerate tags': 'Tags neu erstellen',
  'Regenerate nutrition': 'Nährwerte neu berechnen',
  '{n} serving': '{n} Portion',
  '{n} servings': '{n} Portionen',
  '{n} ingredients##one': '{n} Zutat',
  '{n} ingredients': '{n} Zutaten',
  'No tags yet': 'Noch keine Tags',
  'Loading the recipe…': 'Rezept wird geladen…',

  // AdminUsage and usageLabels
  'The usage report could not be loaded.': 'Der Nutzungsbericht konnte nicht geladen werden.',
  'Period': 'Zeitraum',
  'Last {n} days': 'Letzte {n} Tage',
  'Active people': 'Aktive Personen',
  'Recipes added': 'Neue Rezepte',
  'iPhone imports': 'iPhone-Importe',
  'Recipes sent': 'Gesendete Rezepte',
  'Accounts connected': 'Verknüpfte Konten',
  'Since {date}. Active means opened the app or saved something: a recipe, a plan, a list item, a rating, a share.':
    'Seit {date}. Aktiv heißt: die App geöffnet oder etwas gespeichert – ein Rezept, einen Plan, einen Listeneintrag, eine Bewertung, ein geteiltes Rezept.',
  'Opening the app counts from {date}; before that, only saving did.':
    'Das Öffnen der App zählt seit {date}; davor zählte nur das Speichern.',
  'Opening the app will count from the first visit after this release; until then, only saving does.':
    'Das Öffnen der App zählt ab dem ersten Besuch nach diesem Release; bis dahin zählt nur das Speichern.',
  'Active people per week': 'Aktive Personen pro Woche',
  'Recipes added per week': 'Neue Rezepte pro Woche',
  'Week of {day}: {n} person': 'Woche ab {day}: {n} Person',
  'Week of {day}: {n} people': 'Woche ab {day}: {n} Personen',
  'Week of {day}: {n} recipe': 'Woche ab {day}: {n} Rezept',
  'Week of {day}: {n} recipes': 'Woche ab {day}: {n} Rezepte',
  'Weekly numbers as a table': 'Wochenzahlen als Tabelle',
  'Week of': 'Woche ab',
  'Features used': 'Genutzte Funktionen',
  'From the AI log, which keeps 30 days. Cook mode, timers, filters and printing never reach the server and cannot appear here.':
    'Aus dem KI-Protokoll, das 30 Tage zurückreicht. Kochmodus, Timer, Filter und Drucken erreichen den Server nie und können hier nicht auftauchen.',
  'Nothing in this period.': 'Nichts in diesem Zeitraum.',
  '{n} time##usage': '{n}-mal',
  '{n} times##usage': '{n}-mal',
  '{n} person##usage': '{n} Person',
  '{n} people##usage': '{n} Personen',
  '{n} failed##usage': '{n} fehlgeschlagen',
  'From the iPhone': 'Vom iPhone',
  'Recipes sent with the Shortcuts, by what was shared.':
    'Mit den Kurzbefehlen gesendete Rezepte, nach Art des Geteilten.',
  'People': 'Personen',
  'Last active': 'Zuletzt aktiv',
  'Days active': 'Aktive Tage',
  '{added} <dim>of {total}</dim>': '{added} <dim>von {total}</dim>',
  'Days active, recipes added and AI calls are for the period above.':
    'Aktive Tage, neue Rezepte und KI-Aufrufe beziehen sich auf den Zeitraum oben.',
  'Recipe from a link': 'Rezept aus einem Link',
  'Recipe from a photo': 'Rezept aus einem Foto',
  'Recipe from a screenshot': 'Rezept aus einem Screenshot',
  'Recipe from a PDF': 'Rezept aus einem PDF',
  'Recipe from pasted text': 'Rezept aus eingefügtem Text',
  'Safari page (iPhone Shortcut)': 'Safari-Seite (iPhone-Kurzbefehl)',
  'Shared link (iPhone Shortcut)': 'Geteilter Link (iPhone-Kurzbefehl)',
  'Tags, after saving': 'Tags, nach dem Speichern',
  'Nutrition, after saving': 'Nährwerte, nach dem Speichern',
  'Scaling': 'Skalieren',
  'What can I cook?': 'Was kann ich kochen?',
  'Shopping list from the plan': 'Einkaufsliste aus dem Plan',
  'Cover picture search': 'Titelbild-Suche',
  'Photos': 'Fotos',
  'Safari page': 'Safari-Seite',
  'Shared link': 'Geteilter Link',

  // AdminFeedback
  'Bug': 'Fehler',
  'Idea': 'Idee',
  'Other##feedback kind': 'Sonstiges',
  'New##status': 'Neu',
  'Seen##status': 'Gesehen',
  'Done##status': 'Erledigt',
  'The feedback could not be loaded. If this is right after a deploy, the database migration may still be running.':
    'Das Feedback konnte nicht geladen werden. Direkt nach einem Deploy läuft vielleicht noch die Datenbank-Migration.',
  'The status could not be saved. Please try again.':
    'Der Status konnte nicht gespeichert werden. Bitte versuche es noch einmal.',
  'Loading feedback': 'Feedback wird geladen',
  'No feedback yet': 'Noch kein Feedback',
  'Reports sent from the account menu appear here.':
    'Meldungen aus dem Konto-Menü erscheinen hier.',
  'Unknown account': 'Unbekanntes Konto',
  'Context': 'Kontext',
  'Page {page} of {pages}': 'Seite {page} von {pages}',

  // SystemCheck
  'Warning': 'Warnung',
  'Failing': 'Fehlerhaft',
  'Not checked': 'Nicht geprüft',
  '{n} failing##checks': '{n} fehlerhaft',
  '{n} warning##checks': '{n} Warnung',
  '{n} warnings##checks': '{n} Warnungen',
  'All OK': 'Alles OK',
  'Recipe search': 'Rezeptsuche',
  'Chosen by a user': 'Von einem Nutzer gewählt',
  'Not recorded yet': 'Noch nicht erfasst',
  'No calls': 'Keine Aufrufe',
  '{n} off##reasoning': '{n} aus',
  '{n} minimal##reasoning': '{n} minimal',
  '{n} low##reasoning': '{n} niedrig',
  '{n} on##reasoning': '{n} an',
  '{n} before recording': '{n} vor der Erfassung',
  '{n} refused##reasoning': '{n} abgelehnt',
  'Reasoning was meant to be lowered, but this model refused every lower setting':
    'Das Reasoning sollte gesenkt werden, aber dieses Modell hat jede niedrigere Einstellung abgelehnt',
  'Could not load the configuration.': 'Die Konfiguration konnte nicht geladen werden.',
  'The check could not be run.': 'Die Prüfung konnte nicht ausgeführt werden.',
  'Configuration and reasoning are read without calling anything outside the app. <b>Run check</b> also sends one small request to every AI model, Claude and Gemini, an embedding and an Unsplash search. Those calls appear in the AI logs as <code>health-check</code> and do not count against the daily limit.':
    'Konfiguration und Reasoning werden gelesen, ohne etwas außerhalb der App aufzurufen. <b>Prüfung starten</b> schickt zusätzlich je eine kleine Anfrage an jedes KI-Modell (Claude und Gemini), ein Embedding und eine Unsplash-Suche. Diese Aufrufe stehen im KI-Protokoll als <code>health-check</code> und zählen nicht zum Tageslimit.',
  'Checking…': 'Wird geprüft…',
  'Run check': 'Prüfung starten',
  'Last run {time}': 'Letzter Lauf {time}',
  'Services': 'Dienste',
  'AI models': 'KI-Modelle',
  'Not checked yet. Press Run check.': 'Noch nicht geprüft. Tippe auf „Prüfung starten“.',
  'Lowest reasoning: {level}': 'Niedrigstes Reasoning: {level}',
  'Lowest reasoning: refused': 'Niedrigstes Reasoning: abgelehnt',
  'Answered as <mono>{version}</mono>': 'Antwortete als <mono>{version}</mono>',
  'Reasoning per task': 'Reasoning pro Aufgabe',
  'Calls in the last 7 days': 'Aufrufe der letzten 7 Tage',
  'Task': 'Aufgabe',
  'Model (your settings)': 'Modell (deine Einstellungen)',
  'What ran': 'Was lief',
  'Runs at the lowest reasoning the model accepts: low effort on Claude; off on Gemini 2.5, minimal or low on Gemini 3 and later':
    'Läuft mit dem niedrigsten Reasoning, das das Modell annimmt: niedriger Aufwand bei Claude; aus bei Gemini 2.5, minimal oder niedrig ab Gemini 3',
  "Runs at the model's default reasoning": 'Läuft mit dem Standard-Reasoning des Modells',
  'lowest##reasoning': 'niedrigstes',
  'default##reasoning': 'Standard',
  'Last 7 days': 'Letzte 7 Tage',
  'Configuration': 'Konfiguration',

  // WhatsNew
  "What's new": 'Neuigkeiten',
  '{n} update since your last visit': '{n} Neuerung seit deinem letzten Besuch',
  '{n} updates since your last visit': '{n} Neuerungen seit deinem letzten Besuch',
  "Close what's new": 'Neuigkeiten schließen',
  'Release notes': 'Versionshinweise',
  'Nothing to report yet.': 'Noch nichts zu berichten.',
  'Got it##dismiss': 'Verstanden',

  // Release notes (src/lib/changelog.ts), newest first: each title, then its items
  'Cups in grams, for more ingredients': 'Cups in Gramm, für mehr Zutaten',
  'When a new recipe is read in, the AI estimates what a cup of diced pepper or sliced mushrooms weighs. You see grams, marked “AI estimate”, so you know it is a rough guide.':
    'Beim Einlesen eines neuen Rezepts schätzt die KI, was ein Cup gewürfelte Paprika oder Champignons in Scheiben wiegt. Du siehst Gramm mit dem Hinweis „KI-Schätzung“ und weißt so, dass es ein grober Richtwert ist.',
  'Flour, sugar, rice, cheese, nuts, lentils and many more use a fixed list, now checked against the weights of the US Department of Agriculture. Rice flour, cornstarch and brown sugar were a little too light.':
    'Mehl, Zucker, Reis, Käse, Nüsse, Linsen und vieles mehr rechnet die App mit einer festen Liste um, die jetzt mit den Gewichten des US-Landwirtschaftsministeriums abgeglichen ist. Reismehl, Speisestärke und brauner Zucker waren etwas zu leicht.',
  'It also matters how something is prepared: ground almonds weigh less than whole ones, cooked rice less than dry, and chickpea or potato flour is no longer weighed like wheat flour.':
    'Auch die Zubereitung zählt: Gemahlene Mandeln wiegen weniger als ganze, gekochter Reis weniger als trockener, und Kichererbsen- oder Kartoffelmehl wird nicht mehr wie Weizenmehl gewogen.',
  'Many small repairs': 'Viele kleine Reparaturen',
  'A recipe from a connected account stays in the language you chose for it, on this device.':
    'Ein Rezept aus einem verbundenen Konto bleibt auf diesem Gerät in der Sprache, die du dafür gewählt hast.',
  'Amounts with thousands, fractions and ranges are scaled and converted correctly, and cook mode reads times like “1½ hours”.':
    'Mengen mit Tausendern, Brüchen und Spannen werden richtig umgerechnet, und der Kochmodus erkennt Zeiten wie „1½ Stunden“.',
  'The app no longer reloads for an update while you are writing or cooking.':
    'Die App lädt für ein Update nicht mehr neu, während du schreibst oder kochst.',
  'A new photo chosen while editing a recipe becomes its cover, and a recipe edited in the list is up to date in the planner too.':
    'Ein neues Foto, das du beim Bearbeiten wählst, wird das Titelbild, und ein in der Liste geändertes Rezept ist auch im Plan aktuell.',
  'Shared recipes arrive in your language': 'Geteilte Rezepte kommen in deiner Sprache an',
  'Read a recipe in German and send it to someone: once they accept, it opens in German for them too. They can switch the language at any time, and yours stays as it is.':
    'Du liest ein Rezept auf Deutsch und schickst es jemandem: Nach dem Annehmen öffnet es sich auch dort auf Deutsch. Die Sprache lässt sich dort jederzeit umstellen, deine bleibt, wie sie ist.',
  'Snow in the Speisekammer': 'Schnee in der Speisekammer',
  'Until 6 January the jar wears a red hat, and a little snow falls over your recipes when you open the app.':
    'Bis zum 6. Januar trägt das Glas eine rote Mütze, und beim Öffnen der App fällt etwas Schnee über deine Rezepte.',
  'Not in the mood? Switch off Christmas mood in the account list.':
    'Keine Lust darauf? Schalte „Weihnachtsstimmung“ in der Kontoliste aus.',
  'Recipe cards easier to read': 'Rezeptkarten besser lesbar',
  'Portions, time and when you last cooked a recipe are no longer cut off at the foot of its card on a phone.':
    'Portionen, Zeit und wann du ein Rezept zuletzt gekocht hast, werden unten auf der Karte am Handy nicht mehr abgeschnitten.',
  'Editing a recipe, made for the phone': 'Rezepte bearbeiten, fürs Handy gemacht',
  'Every step has its own field: tap step 5, change it, save. Basics, Ingredients and Instructions are one tap away at the top.':
    'Jeder Schritt hat sein eigenes Feld: Schritt 5 antippen, ändern, speichern. Grunddaten, Zutaten und Zubereitung erreichst du oben mit einem Tipp.',
  'Move steps and ingredients by dragging their handle, and add a new step exactly where it belongs.':
    'Schritte und Zutaten verschiebst du am Griff, und einen neuen Schritt fügst du genau da ein, wo er hingehört.',
  'One amount in every language': 'Eine Menge in jeder Sprache',
  'An amount is now the same in every language a recipe is shown in. Change it in a translation and the recipe itself changes, with the shopping list and every other language.':
    'Eine Menge ist jetzt in jeder Sprache gleich, in der ein Rezept angezeigt wird. Änderst du sie in einer Übersetzung, ändert sich das Rezept selbst, mit der Einkaufsliste und allen anderen Sprachen.',
  'Cups, ounces and pounds are shown in grams or millilitres, marked with ≈, with the amount as the recipe writes it underneath. Spoons stay spoons. Settings → General → Amounts shows them as written instead.':
    'Cups, Unzen und Pfund werden in Gramm oder Millilitern angezeigt, mit ≈ markiert, und darunter steht die Menge, wie sie im Rezept steht. Löffel bleiben Löffel. Unter Einstellungen → Allgemein → Mengen siehst du sie stattdessen wie geschrieben.',
  'Translations you can correct': 'Übersetzungen, die du korrigieren kannst',
  'While a recipe is shown in a translation, Edit translation in the ⋯ menu changes its title, description, ingredients and steps in that language. The original stays as it is.':
    'Wird ein Rezept in einer Übersetzung angezeigt, änderst du über „Übersetzung bearbeiten“ im ⋯-Menü Titel, Beschreibung, Zutaten und Schritte in dieser Sprache. Das Original bleibt, wie es ist.',
  'Dishes keep their shape': 'Gerichte behalten ihre Form',
  'A dish with a shape of its own, like Franzbrötchen, is now described so that new paintings keep it instead of turning it into something more familiar.':
    'Ein Gericht mit eigener Form, etwa Franzbrötchen, wird jetzt so beschrieben, dass neue Gemälde diese Form behalten, statt etwas Bekannteres daraus zu machen.',
  'Scenes that suit the dish': 'Szenen, die zum Gericht passen',
  'A new painting of a dish is set where it belongs: cookies cool on a rack or wait for afternoon coffee, and noodles no longer come fresh from the oven.':
    'Ein neues Gemälde zeigt das Gericht dort, wo es hingehört: Plätzchen kühlen auf dem Gitter aus oder warten auf den Nachmittagskaffee, und Nudeln kommen nicht mehr frisch aus dem Ofen.',
  'A cleaner close button': 'Ein ruhigerer Schließen-Knopf',
  'The button that closes a recipe is now a plain round disc, without the uneven edges it had.':
    'Der Knopf, der ein Rezept schließt, ist jetzt eine schlichte runde Scheibe, ohne die unruhigen Ränder von vorher.',
  'Mark the days you cooked a recipe: it shows when you last made it and how often, and the list can show what you have not cooked for a while.': 'Markiere, an welchen Tagen du ein Rezept gekocht hast: Es zeigt, wann du es zuletzt gemacht hast und wie oft, und die Liste zeigt dir, was du länger nicht gekocht hast.',
  'Paintings load faster': 'Gemälde laden schneller',
  'Paintings are now stored about four times smaller, so recipes with a painting open faster on your phone.':
    'Gemälde werden jetzt etwa viermal kleiner gespeichert, so öffnen sich Rezepte mit Gemälde auf dem Handy schneller.',
  'Sent recipes keep their photos': 'Geschickte Rezepte behalten ihre Fotos',
  'A recipe someone sends you, alone or in a collection, now arrives with all its photos, not only the cover.':
    'Ein Rezept, das dir jemand schickt, allein oder in einer Sammlung, kommt jetzt mit allen Fotos an, nicht nur mit dem Titelbild.',
  'Saving a connected account\'s recipe to your own takes its photos too.':
    'Speicherst du ein Rezept eines verbundenen Kontos bei dir, kommen seine Fotos mit.',
  'A recipe\'s cover is now always among its photos, so you can switch back to it from a painting.':
    'Das Titelbild eines Rezepts ist jetzt immer bei seinen Fotos, so kannst du vom Gemälde jederzeit zurück zum Foto wechseln.',
  'Deleting a photo from your recipe no longer removes it from the copies you have sent.':
    'Löschst du ein Foto aus deinem Rezept, verschwindet es nicht mehr aus den Kopien, die du verschickt hast.',
  'Paintings: clearer, and a cover of your own':
    'Gemälde: übersichtlicher, und ein eigenes Titelbild',
  'A recipe\'s paintings now have their own overview, which keeps the large picture in view while you look through the styles.':
    'Die Gemälde eines Rezepts haben eine eigene Übersicht, in der das große Bild sichtbar bleibt, während du die Stile durchsiehst.',
  'A style still on its way says it arrives by tomorrow. Paint now paints it at once.':
    'Ein Stil, der noch unterwegs ist, sagt, dass er bis morgen kommt. „Jetzt malen“ malt ihn sofort.',
  'Switching scenes is instant and paints nothing. Deleting a scene or a picture can be undone for a few seconds.':
    'Szenen wechseln sofort und malen nichts. Eine gelöschte Szene oder ein gelöschtes Bild lässt sich ein paar Sekunden lang zurückholen.',
  'Use as cover works for photos and paintings, and everyone who sees a recipe chooses their own cover.':
    '„Als Titelbild verwenden“ geht für Fotos und Gemälde, und jede Person, die ein Rezept sieht, wählt ihr eigenes Titelbild.',
  'Surprise me is now called Creative, with New idea for another one.':
    '„Überrasch mich“ heißt jetzt „Kreativ“, mit „Neue Idee“ für eine weitere.',
  'A painting always shows its style.':
    'Ein Gemälde zeigt immer seinen Stil.',
  'Settings explain every style, with its epoch and best-known painters, and Random gives every recipe a style of its own.':
    'Die Einstellungen erklären jeden Stil mit Epoche und bekanntesten Malern, und „Zufällig“ gibt jedem Rezept einen eigenen Stil.',
  'Pictures in the style you like': 'Bilder in deinem Stil',
  'Choose how the painted pictures of dishes look to you, in Settings → General → Style of your pictures: Baroque, Impressionism, Post-Impressionism, Cubism, Pop Art, Modern or Surprise me.':
    'Wähle unter Einstellungen → Allgemein → Stil deiner Bilder, wie die gemalten Bilder von Gerichten für dich aussehen: Barock, Impressionismus, Postimpressionismus, Kubismus, Pop Art, Moderne oder Überrasch mich.',
  'A recipe can show another style just for you: tap Pictures in every style among its photos and choose Use for this recipe. Back to my style undoes it. What you choose changes only what you see.':
    'Ein Rezept kann nur für dich einen anderen Stil zeigen: Tippe bei seinen Fotos auf „Bilder in jedem Stil“ und wähle „Für dieses Rezept nehmen“. „Zurück zu meinem Stil“ macht es rückgängig. Was du wählst, ändert nur, was du siehst.',
  'New scene paints the dish anew, from another angle. The earlier scenes stay under Other scenes, and you can choose one again.':
    '„Neue Szene“ malt das Gericht neu, aus einem anderen Blickwinkel. Die früheren Szenen bleiben unter „Andere Szenen“, und du kannst eine davon wieder wählen.',
  'Every picture is kept: a picture painted again keeps the one before it, and Show this one brings it back.':
    'Jedes Bild bleibt erhalten: Wird ein Bild neu gemalt, bleibt das vorige, und „Dieses zeigen“ holt es zurück.',
  'Cook mode cooks what you see': 'Der Kochmodus kocht, was du siehst',
  'Cook mode now uses the servings you chose in the recipe. It used to go back to the original amounts.':
    'Der Kochmodus übernimmt jetzt die Portionen, die du im Rezept eingestellt hast. Bisher sprang er auf die ursprünglichen Mengen zurück.',
  'Temperatures in cook mode are shown in your unit (°C or °F), and a translated recipe keeps its translated title.':
    'Temperaturen stehen im Kochmodus in deiner Einheit (°C oder °F), und ein übersetztes Rezept behält seinen übersetzten Titel.',
  'Scaling handles amounts like ½ TL, 1 1/2 EL and 1,5 kg correctly: before, doubling 1/2 gave 2/4 and doubling 1,5 kg gave 2,10 kg.':
    'Das Umrechnen klappt jetzt auch bei Mengen wie ½ TL, 1 1/2 EL und 1,5 kg: Bisher wurde aus doppelt 1/2 „2/4“ und aus doppelt 1,5 kg „2,10 kg“.',
  'Talk to an AI while you cook': 'Beim Kochen mit einer KI reden',
  '⋯ → Copy for an AI chat copies the recipe as you see it, scaled and translated. Paste it into a chat with Claude or another assistant and ask while you cook.':
    '⋯ → Für KI-Chat kopieren kopiert das Rezept so, wie du es siehst, umgerechnet und übersetzt. Füge es in einen Chat mit Claude oder einer anderen KI ein und frag beim Kochen nach.',
  'Earlier pictures are kept': 'Frühere Bilder bleiben',
  '⋯ → New picture keeps the picture made before among the photos. Tap it there to make it the cover again.':
    '⋯ → Neues Bild behält das bisherige Bild bei den Fotos. Dort kannst du es wieder zum Titelbild machen.',
  'Delete the newest picture, and the one before it comes back.': 'Löschst du das neueste Bild, kommt das vorige zurück.',
  'Dishes painted as a still life': 'Gerichte als Stillleben gemalt',
  'New pictures of dishes are painted like an old still life, each dish on a table of its own, in a light of its own.': 'Neue Bilder von Gerichten werden wie ein altes Stillleben gemalt, jedes Gericht auf seinem eigenen Tisch, in seinem eigenen Licht.',
  'Pictures made before stay as they are. ⋯ → New picture paints a new one.': 'Fertige Bilder bleiben, wie sie sind. ⋯ → Neues Bild malt ein neues.',
  'Drawings with their ingredients': 'Zeichnungen mit Zutaten',
  'A drawing of a dish now shows one or two of the ingredients that make it, beside it: a bar of chocolate next to a chocolate mousse, cinnamon sticks next to cinnamon biscuits.':
    'Eine Zeichnung zeigt jetzt neben dem Gericht ein, zwei Zutaten, die es ausmachen: eine Tafel Schokolade neben der Mousse, Zimtstangen neben den Zimtplätzchen.',
  'Drawings made before stay as they are. ⋯ → Draw again makes a new one with them.':
    'Ältere Zeichnungen bleiben, wie sie sind. Mit ⋯ → Neu zeichnen entsteht eine neue mit Zutaten.',
  'Send to people you know': 'An Bekannte senden',
  'Sending a recipe or a collection now starts with the people you have shared with before, by name. Tap one and send, no address to type.':
    'Beim Senden eines Rezepts oder einer Sammlung siehst du jetzt zuerst die Personen, mit denen du schon geteilt hast, mit Namen. Antippen und senden, ohne Adresse.',
  'Someone appears there once they have accepted something from you, or you from them.':
    'Eine Person erscheint dort, sobald sie etwas von dir angenommen hat oder du etwas von ihr.',
  'Give a person a name of your own, or stop suggesting them, right in the send window.':
    'Du kannst einer Person direkt beim Senden einen eigenen Namen geben oder sie nicht mehr vorschlagen lassen.',
  'Notices at the bottom': 'Meldungen unten',
  'Notices now appear at the bottom of the screen, above the tab bar, instead of over the top corner, where they could hide a close button.':
    'Meldungen erscheinen jetzt unten über der Leiste statt oben in der Ecke, wo sie einen Schließen-Knopf verdecken konnten.',
  'Only one shows at a time. Tap its ✕ or swipe it down to dismiss it sooner.':
    'Es ist immer nur eine zu sehen. Mit dem ✕ oder einem Wisch nach unten verschwindet sie sofort.',
  'Creating a drawing now shows in the recipe’s photos while it is being made. If you close the recipe first, a notice tells you when it is ready.':
    'Während eine Zeichnung entsteht, siehst du das jetzt bei den Fotos des Rezepts. Schließt du das Rezept vorher, sagt dir eine Meldung, wenn sie fertig ist.',
  'Send a whole collection': 'Ganze Sammlungen senden',
  'Open a collection and tap the paper plane to send it to someone by email, like a single recipe.':
    'Öffne eine Sammlung und tippe auf den Papierflieger, um sie per E-Mail an jemanden zu senden, wie ein einzelnes Rezept.',
  'It arrives in their inbox with its cover. Accepting it gives them the collection with copies of your recipes in it; recipes they already have are not copied twice.':
    'Die Sammlung kommt mit Titelbild in der Inbox an. Wer sie annimmt, bekommt die Sammlung mit Kopien deiner Rezepte darin; Rezepte, die schon da sind, werden nicht doppelt angelegt.',
  'Cards in the inbox now have their buttons underneath, so nothing runs off a narrow screen.':
    'Die Karten in der Inbox haben ihre Knöpfe jetzt darunter, damit auf schmalen Bildschirmen nichts über den Rand ragt.',
  'Speisekammer in handwriting': 'Speisekammer in Schreibschrift',
  'The name at the top is now written in a flowing script, like a label on a preserving jar, and set larger on the phone.':
    'Der Name oben steht jetzt in geschwungener Schreibschrift, wie ein Etikett auf einem Einmachglas, und ist auf dem Handy größer.',
  'Collections with covers': 'Sammlungen mit Titelbild',
  'Your collections sit above the filters as cards, each with photos of its recipes, like albums.':
    'Deine Sammlungen stehen jetzt als Kacheln über den Filtern, jede mit Fotos ihrer Rezepte, wie Fotoalben.',
  'Tap the heading “Collections” to fold them away. They stay folded until you open them again.':
    'Tippe auf die Überschrift „Sammlungen“, um sie einzuklappen. Dann bleiben sie zu, bis du sie wieder öffnest.',
  'In a recipe, “Add to a collection” shows every collection with a tick. One tap puts the recipe in or takes it out.':
    'Im Rezept zeigt „Zu einer Sammlung hinzufügen“ alle Sammlungen mit einem Häkchen. Ein Tipp legt das Rezept hinein oder nimmt es heraus.',
  'Pieces, loaves and trays': 'Stück, Brote und Bleche',
  'A recipe now says what its number counts: servings, pieces, a loaf, a cake, a tray or jars. Cookies say “Makes 50 pieces” instead of “Serves 50”.':
    'Ein Rezept sagt jetzt, was seine Zahl zählt: Portionen, Stück, ein Brot, einen Kuchen, ein Blech oder Gläser. Bei Plätzchen steht „Ergibt 50 Stück“ statt „Für 50 Portionen“.',
  'The nutrition is per piece, per loaf or per tray to match.': 'Die Nährwerte gelten passend dazu pro Stück, pro Brot oder pro Blech.',
  'New recipes are read with their unit. You can change it in the editor, next to the number.':
    'Neue Rezepte werden mit ihrer Einheit gelesen. Im Editor kannst du sie neben der Zahl ändern.',
  'Older recipes where this was wrong are being put right.': 'Ältere Rezepte, bei denen das nicht stimmte, werden nachgebessert.',
  'Photos on the phone': 'Fotos auf dem Handy',
  'Tap a photo in a recipe to see it large. Underneath are two big buttons: use it as the cover, or delete it.':
    'Tippe auf ein Foto im Rezept, um es groß zu sehen. Darunter sind zwei große Knöpfe: als Titelbild verwenden oder löschen.',
  'Swipe sideways to go to the next photo.': 'Wische zur Seite, um zum nächsten Foto zu kommen.',
  'Plan without a day': 'Ohne Tag einplanen',
  'Not sure yet when you will cook it? The plan now has “No day yet” for dishes whose day is still open.':
    'Noch nicht sicher, wann du es kochst? Im Plan gibt es jetzt „Noch ohne Tag“ für Gerichte, deren Tag noch offen ist.',
  'They go on the shopping list like the rest of the week, and you give them a day later: ⋯ → Choose a day.':
    'Diese Gerichte kommen wie der Rest der Woche auf die Einkaufsliste, und den Tag gibst du ihnen später: ⋯ → Tag wählen.',
  'Adding a recipe to the plan, you can choose “No day yet” instead of a day.':
    'Wenn du ein Rezept einplanst, kannst du statt eines Tages „Noch ohne Tag“ wählen.',
  'Asking about a recipe': 'Fragen zum Rezept',
  'Tap a suggestion and you see the whole question: the field now grows with it.':
    'Tippst du einen Vorschlag an, siehst du die ganze Frage: Das Feld wächst jetzt mit.',
  '“I’m missing …” and “I only have …” start the question for you: just add the ingredient.':
    '„Mir fehlt …“ und „Ich habe nur …“ fangen die Frage für dich an: Du ergänzt nur noch die Zutat.',
  'Under “Ask about this recipe” you now see a question that fits the dish.':
    'Unter „Frag zu diesem Rezept“ steht jetzt eine Frage, die zum Gericht passt.',
  'Your account list has a new entry, “About Speisekammer”: the jar up close, since when the app exists, who made it, and which version you are running.':
    'In deiner Kontoliste gibt es einen neuen Eintrag, „Über Speisekammer“: das Glas aus der Nähe, seit wann es die App gibt, wer sie gemacht hat und welche Version du gerade nutzt.',
  'The jar is no longer a button in the top bar. Perhaps it is worth a closer look in its new place.':
    'Das Glas ist oben in der Leiste kein Knopf mehr. Vielleicht lohnt sich an seinem neuen Platz ein genauerer Blick.',
  'Pull down to refresh your recipes': 'Zum Aktualisieren nach unten ziehen',
  'Questions that fit the recipe': 'Fragen, die zum Rezept passen',
  '“Ask about this recipe” now suggests questions that fit the dish, like “No pizza stone?” for a pizza, instead of the same ideas for every recipe. Tap one to put it in the field.':
    '„Frag zu diesem Rezept“ schlägt jetzt Fragen vor, die zum Gericht passen, etwa „Kein Pizzastein?“ bei einer Pizza, statt bei jedem Rezept dieselben Ideen. Tipp eine an, um sie ins Feld zu übernehmen.',
  'Recipes you add from now on get their questions straight away. Older recipes keep the general ideas until they have been read again.':
    'Neue Rezepte bekommen ihre Fragen sofort. Ältere Rezepte zeigen die allgemeinen Ideen, bis sie noch einmal gelesen wurden.',
  'The steps come right after the ingredients': 'Die Schritte stehen direkt nach den Zutaten',
  'On a phone, an open recipe now shows the steps straight after the ingredients. The calories and nutrients come after the steps.': 'Auf dem Handy zeigt ein geöffnetes Rezept die Schritte jetzt direkt nach den Zutaten. Kalorien und Nährwerte kommen nach den Schritten.',
  'A recipe without a photo takes up much less room, in the list and when you open it, so more recipes fit on the screen.': 'Ein Rezept ohne Foto braucht viel weniger Platz, in der Liste und geöffnet, so passen mehr Rezepte auf den Bildschirm.',
  'An open recipe is a sheet you can pull down': 'Ein geöffnetes Rezept lässt sich nach unten wegziehen',
  'On a phone, an open recipe now has rounded corners at the top and a small bar in the middle, like the filters. Pull it down by the bar, or from the top of the recipe, to close it.': 'Auf dem Handy hat ein geöffnetes Rezept jetzt oben abgerundete Ecken und in der Mitte einen kleinen Balken, wie die Filter. Zieh es am Balken oder vom Anfang des Rezepts nach unten, um es zu schließen.',
  'At the top of your recipes, pull the list down and let go: it loads again, with a small spinner while it does. A recipe you have just sent from your iPhone shows up straight away.':
    'Zieh die Rezeptliste ganz oben nach unten und lass los: Die Liste wird neu geladen, solange dreht sich ein kleiner Kreis. Ein Rezept, das du gerade vom iPhone geschickt hast, erscheint so sofort.',
  'Bake or cook: the right word for the time': 'Backen oder Kochen: das richtige Wort für die Zeit',
  'A recipe\'s second time now says "Bake" for a cake, bread or biscuits and "Cook" for everything else, in the recipe, on paper and in the editor. In German it used to say "Garen" for every recipe.':
    'Die zweite Zeitangabe eines Rezepts heißt jetzt „Backen“ bei Kuchen, Brot oder Plätzchen und „Kochen“ bei allem anderen – im Rezept, auf dem Ausdruck und im Editor. Bisher stand dort bei jedem Rezept „Garen“.',
  'Which word is shown follows the recipe\'s "Baking" tag, like the Bake button. If a recipe says the wrong one, add or remove that tag.':
    'Welches Wort erscheint, richtet sich wie beim Backen-Knopf nach dem Tag „Backen“. Steht bei einem Rezept das falsche, füge den Tag hinzu oder entferne ihn.',
  'A shopping list for the meals you choose, and smoother on a phone':
    'Eine Einkaufsliste für die Gerichte, die du auswählst – und flüssiger auf dem Handy',
  'Shopping shows the meals your list is for: today and the next 7 days. Untick a meal to leave it off, and set how many portions you are cooking; the amounts on the list follow.':
    'Der Einkauf zeigt, für welche Gerichte deine Liste ist: heute und die nächsten 7 Tage. Nimm ein Gericht heraus, wenn es nicht auf die Liste soll, und stell ein, für wie viele Portionen du kochst; die Mengen auf der Liste richten sich danach.',
  'After you change the meals, the page says so and offers “Update list”. Nothing is rebuilt behind your back.':
    'Wenn du die Gerichte änderst, sagt die Seite das und bietet „Liste aktualisieren“ an. Nichts wird hinter deinem Rücken neu erstellt.',
  'Meals planned for today are now on the list too. They used to be left out.':
    'Gerichte, die für heute geplant sind, kommen jetzt auch auf die Liste. Bisher fehlten sie.',
  'Bought items move to “Done” at the bottom, where you can put one back or remove them all. Clearing the whole list asks first.':
    'Gekaufte Artikel wandern nach unten zu „Erledigt“. Dort kannst du einen zurückholen oder alle entfernen. Vor dem Leeren der ganzen Liste wird gefragt.',
  'The planner shows the portions of each meal; tap the number to change it.':
    'Der Plan zeigt die Portionen jedes Gerichts; tipp auf die Zahl, um sie zu ändern.',
  'The shopping page has been redrawn to match the rest of the app.':
    'Die Einkaufsseite ist neu gestaltet und passt jetzt zum Rest der App.',
  'Typing no longer zooms the page on an iPhone.':
    'Beim Tippen zoomt die Seite auf dem iPhone nicht mehr heran.',
  'A sheet that comes up from the bottom can be closed by pulling it down.':
    'Ein Blatt, das von unten kommt, lässt sich schließen, indem du es nach unten ziehst.',
  'The tabs at the bottom react to the first tap, also right after scrolling.':
    'Die Tabs unten reagieren auf das erste Tippen, auch direkt nach dem Scrollen.',
  'A calmer top bar, and everything about you in one place':
    'Eine ruhigere Kopfleiste – und alles zu dir an einem Ort',
  'On a phone, your account is now the last tab at the bottom (“You”). Settings, dark mode, What’s new, feedback and sign-out are all there, so the top bar keeps just Suggest and Add recipe. On a computer the same list opens from your avatar.':
    'Auf dem Handy ist dein Konto jetzt der letzte Tab ganz unten („Du“). Einstellungen, Dunkelmodus, Neuigkeiten, Feedback und Abmelden findest du dort, oben bleiben nur Vorschlag und Rezept hinzufügen. Am Computer öffnet sich dieselbe Liste über deinen Avatar.',
  'You can set your name (You → Your name). Your avatar then shows your initials instead of the first letter of your email address.':
    'Du kannst deinen Namen festlegen (Du → Dein Name). Dein Avatar zeigt dann deine Initialen statt des ersten Buchstabens deiner E-Mail-Adresse.',
  'Filters: one “Filters” button shows every tag at once, by group. What you choose appears beside it and can be removed with ✕. “Shared” moved to the end of the row.':
    'Filter: Ein Button „Filter“ zeigt alle Tags auf einmal, nach Gruppen sortiert. Deine Auswahl steht daneben und lässt sich mit ✕ entfernen. „Geteilt“ steht jetzt am Ende der Zeile.',
  'Collections sit on one line. “+” adds one, and “Edit” lets you rename or delete them, which was not possible on a phone before. Deleting asks first and never deletes recipes.':
    'Sammlungen stehen in einer Zeile. Mit „+“ legst du eine an, über „Bearbeiten“ kannst du sie umbenennen oder löschen – das ging auf dem Handy bisher nicht. Vor dem Löschen wird nachgefragt, und Rezepte werden dabei nie gelöscht.',
  'A recipe can start a new collection right from its own page.':
    'Aus einem Rezept heraus kannst du direkt eine neue Sammlung anlegen.',
  'The sort order is a small button beside the search, which gives the search field the room.':
    'Die Sortierung ist jetzt ein kleiner Button neben der Suche – so hat das Suchfeld mehr Platz.',
  '“What can I cook?” has been redrawn to match the rest of the app.':
    '„Was kann ich kochen?“ wurde neu gestaltet und passt jetzt zum Rest der App.',
  'Exporting your recipes now asks before it downloads.':
    'Der Export deiner Rezepte fragt jetzt nach, bevor er herunterlädt.',
  'Better search, a screen that stays on, and a way to tell us':
    'Bessere Suche, ein Bildschirm, der an bleibt, und ein Weg, uns zu schreiben',
  'Search finds more: “Kartoffel” now finds “Kartoffeln” and “Kartoffelsuppe”, “Suppe” finds “Kartoffelsuppe”, and results appear while you are still typing a word. Several words work together, and tags are searched too.':
    'Die Suche findet mehr: „Kartoffel“ findet jetzt auch „Kartoffeln“ und „Kartoffelsuppe“, „Suppe“ findet „Kartoffelsuppe“, und Ergebnisse erscheinen schon, während du noch tippst. Mehrere Wörter wirken zusammen, und auch Tags werden durchsucht.',
  'In cook mode the screen stays on, so the phone no longer dims and locks while your hands are busy. (In low power mode the phone may still decide otherwise.)':
    'Im Kochmodus bleibt der Bildschirm an – das Handy dunkelt nicht mehr ab und sperrt sich nicht, während du die Hände voll hast. (Im Stromsparmodus kann das Handy trotzdem anders entscheiden.)',
  'Shopping list: you can add your own items at the top, and “Generate” now keeps them. It used to replace the whole list.':
    'Einkaufsliste: Oben kannst du eigene Einträge hinzufügen, und „Erstellen“ behält sie jetzt. Bisher wurde die ganze Liste ersetzt.',
  'Send feedback: the account menu has a new entry for reporting a fault or sending an idea.':
    'Feedback senden: Im Konto-Menü gibt es einen neuen Eintrag, um einen Fehler zu melden oder eine Idee zu schicken.',
  '“Save as new recipe” after AI Scale is gone. It did not work, and scaling the same recipe again costs nothing extra.':
    '„Als neues Rezept speichern“ nach dem KI-Skalieren gibt es nicht mehr. Es hat nicht funktioniert, und dasselbe Rezept noch einmal zu skalieren kostet nichts extra.',
  'Speisekammer is by invitation for now, and the sign-in screen says what happens to your data.':
    'Speisekammer ist vorerst nur auf Einladung zugänglich, und die Anmeldeseite sagt, was mit deinen Daten passiert.',
  'After signing in, your recipes are there at once. The list used to look empty until you tapped a filter or searched.':
    'Nach dem Anmelden sind deine Rezepte sofort da. Bisher wirkte die Liste leer, bis du einen Filter angetippt oder gesucht hast.',
  'The top bar fits the screen': 'Die Kopfleiste passt auf den Bildschirm',
  'On phones 360 pixels wide, many Android phones among them, the bar at the top no longer runs past the edge of the screen, so the page no longer slides sideways when you swipe.':
    'Auf Handys mit 360 Pixeln Breite – darunter viele Android-Geräte – ragt die Leiste oben nicht mehr über den Bildschirmrand. Die Seite rutscht beim Wischen also nicht mehr zur Seite.',
  'On phones its buttons sit a little closer together, and on the narrowest ones the app’s name is a little smaller.':
    'Auf Handys sitzen ihre Buttons etwas enger, und auf den schmalsten ist der Name der App etwas kleiner.',
  'On a computer, the buttons at the top no longer stick out past the right edge of the page. To make room for the tabs, Suggest is now a round wand button there, as on a phone.':
    'Am Computer ragen die Buttons oben nicht mehr über den rechten Seitenrand. Damit die Tabs Platz haben, ist Vorschlag dort jetzt ein runder Button mit Zauberstab, wie auf dem Handy.',
  'Privacy and safety fixes': 'Korrekturen für Datenschutz und Sicherheit',
  'Photos you send from your iPhone are now stored without their hidden details, such as where they were taken.':
    'Fotos, die du vom iPhone schickst, werden jetzt ohne ihre versteckten Angaben gespeichert – etwa den Aufnahmeort.',
  'Signing out now removes the offline copy of your recipes from this device, so the next person to use it cannot see them.':
    'Beim Abmelden wird jetzt die Offline-Kopie deiner Rezepte von diesem Gerät entfernt, damit die nächste Person sie nicht sehen kann.',
  'Declining an invitation to connect accounts now really declines it. It used to stay in your inbox.':
    'Eine Einladung zum Verknüpfen von Konten abzulehnen lehnt sie jetzt wirklich ab. Bisher blieb sie in deiner Inbox.',
  'Connecting accounts now needs a confirmed email address, and recipes sent to you can only be accepted from one.':
    'Konten zu verknüpfen setzt jetzt eine bestätigte E-Mail-Adresse voraus, und an dich gesendete Rezepte lassen sich nur mit einer solchen annehmen.',
  'Password reset fixed': 'Passwort zurücksetzen repariert',
  'The link in a “reset your password” email now asks for a new password, as it should. It used to sign you straight in without letting you set one.':
    'Der Link in der E-Mail zum Zurücksetzen des Passworts fragt jetzt nach einem neuen Passwort, wie es sein soll. Bisher wurdest du direkt angemeldet, ohne eines festlegen zu können.',
  'One Shortcut for pages and links': 'Ein Kurzbefehl für Seiten und Links',
  'The Safari Shortcut now takes links from Instagram and other apps too, so one entry in the share sheet does both: in Safari it reads the page you have open, anywhere else it sends the link.':
    'Der Safari-Kurzbefehl nimmt jetzt auch Links aus Instagram und anderen Apps an. Ein Eintrag im Teilen-Menü erledigt beides: In Safari liest er die geöffnete Seite, überall sonst schickt er den Link.',
  'The separate “Send link to Speisekammer” Shortcut is no longer needed, and it appeared in Safari as well. The steps for the combined one are under Settings → iPhone Shortcuts.':
    'Der separate Kurzbefehl „Send link to Speisekammer“ wird nicht mehr gebraucht – er tauchte außerdem auch in Safari auf. Die Schritte für den kombinierten findest du unter Einstellungen → iPhone-Kurzbefehle.',
  'Tidier Settings': 'Aufgeräumte Einstellungen',
  'The tabs in Settings fit on one row of a phone, and the AI models have a tab of their own instead of sitting at the end of General.':
    'Die Tabs in den Einstellungen passen auf dem Handy in eine Zeile, und die KI-Modelle haben einen eigenen Tab, statt am Ende von „Allgemein“ zu stehen.',
  'The tabs in Settings and on the admin dashboard look like the app’s main tab bar, and work with the arrow keys.':
    'Die Tabs in den Einstellungen und im Admin-Dashboard sehen aus wie die Haupt-Tableiste der App und lassen sich mit den Pfeiltasten bedienen.',
  'Recipes from Instagram': 'Rezepte von Instagram',
  'A third iPhone Shortcut, “Send link to Speisekammer”: on an Instagram post or reel, tap Share and send it. The recipe is read from the post’s caption. Set it up under Settings → iPhone Shortcuts. Links from other apps work too.':
    'Ein dritter iPhone-Kurzbefehl, „Send link to Speisekammer“: Tippe bei einem Instagram-Beitrag oder Reel auf Teilen und schick ihn ab. Das Rezept wird aus der Bildunterschrift des Beitrags gelesen. Eingerichtet wird er unter Einstellungen → iPhone-Kurzbefehle. Links aus anderen Apps funktionieren auch.',
  'An Instagram link pasted into Add recipe → Website works the same way.':
    'Ein Instagram-Link, den du unter Rezept hinzufügen → Website einfügst, funktioniert genauso.',
  'Recipes from Instagram keep their photo. Instagram’s picture links stop working after a few days, so Speisekammer now keeps its own copy.':
    'Rezepte von Instagram behalten ihr Foto. Instagrams Bildlinks funktionieren nach ein paar Tagen nicht mehr, deshalb bewahrt Speisekammer jetzt eine eigene Kopie auf.',
  'Ingredients in cook mode': 'Zutaten im Kochmodus',
  'Cook mode shows the ingredients each step needs right under it, with amounts. Tap one to tick it off.':
    'Der Kochmodus zeigt direkt unter jedem Schritt die Zutaten, die er braucht, mit Mengen. Tippe eine an, um sie abzuhaken.',
  'The full list has its own Ingredients button. On a phone it slides up from the bottom, so the step stays in view.':
    'Die ganze Liste hat einen eigenen Button „Zutaten“. Auf dem Handy fährt sie von unten herein, sodass der Schritt sichtbar bleibt.',
  'The delete confirmation has bigger buttons.': 'Die Löschbestätigung hat größere Buttons.',
  'The iPhone Shortcuts answer at once': 'Die iPhone-Kurzbefehle antworten sofort',
  'Sending a picture or a Safari page now says “Got it” as soon as it has arrived, instead of waiting while the recipe is read. The recipe appears among your recipes about a minute later, marked New.':
    'Wenn du ein Bild oder eine Safari-Seite schickst, kommt jetzt sofort „Got it“, sobald alles angekommen ist – statt zu warten, bis das Rezept gelesen ist. Das Rezept erscheint etwa eine Minute später bei deinen Rezepten, als „Neu“ markiert.',
  'Filter by more, and combine filters': 'Nach mehr filtern und Filter kombinieren',
  'Above your recipes: Diet, Cuisine, Meal, Main ingredient and More each open a menu, so every tag can be filtered by. Pick from several to combine them, for example Vegetarian and Italian.':
    'Über deinen Rezepten öffnen Ernährung, Küche, Gericht, Hauptzutat und Mehr jeweils ein Menü, sodass sich nach jedem Tag filtern lässt. Wähle aus mehreren, um sie zu kombinieren – zum Beispiel vegetarisch und italienisch.',
  'New tags: German, Chicken, Meat, Fish & Seafood, Pasta, Salad, Casserole and Meal Prep. New recipes get them automatically; for an older one, use ⋯ → Regenerate tags.':
    'Neue Tags: Deutsch, Hähnchen, Fleisch, Fisch & Meeresfrüchte, Pasta, Salat, Auflauf und Meal Prep. Neue Rezepte bekommen sie automatisch; bei einem älteren nutze ⋯ → Tags neu erstellen.',
  'A calmer way to add recipes': 'Rezepte hinzufügen, ruhiger',
  'Adding a recipe starts with a choice: from a website, photos, a PDF or text, or Enter it manually for the full editor.':
    'Ein Rezept hinzuzufügen beginnt mit einer Auswahl: von einer Website, aus Fotos, einem PDF oder Text – oder „Selbst eingeben“ für den vollständigen Editor.',
  'While a recipe is read, the key opens the vault and puts it in. No more second message in the corner.':
    'Während ein Rezept gelesen wird, öffnet der Schlüssel den Tresor und legt es hinein. Keine zweite Meldung in der Ecke mehr.',
  'Filters and tags have a cleaner look, with icons instead of emoji, and the ingredients on each card are a simple list.':
    'Filter und Tags sehen aufgeräumter aus, mit Icons statt Emoji, und die Zutaten auf jeder Karte sind eine schlichte Liste.',
  'The key now shows in the browser tab.': 'Der Schlüssel ist jetzt im Browser-Tab zu sehen.',
  'Save recipes straight from Safari': 'Rezepte direkt aus Safari speichern',
  'A second iPhone Shortcut, Save page to Speisekammer: open a recipe in Safari, tap Share and it is saved with its link. It works for sites like REWE and EDEKA that block the link import.':
    'Ein zweiter iPhone-Kurzbefehl, „Save page to Speisekammer“: Öffne ein Rezept in Safari, tippe auf Teilen, und es wird samt Link gespeichert. Das klappt auch bei Seiten wie REWE und EDEKA, die den Import per Link blockieren.',
  'Set it up under Settings → iPhone Shortcuts. It uses the same key as the Photos Shortcut, and needs Allow Running Scripts turned on once in the Shortcuts settings.':
    'Eingerichtet wird er unter Einstellungen → iPhone-Kurzbefehle. Er nutzt denselben Schlüssel wie der Fotos-Kurzbefehl; dafür muss in den Einstellungen der Kurzbefehle-App einmal „Ausführen von Skripten erlauben“ eingeschaltet werden.',
  'When a website will not share its recipe': 'Wenn eine Website ihr Rezept nicht herausgibt',
  'Some sites, REWE and EDEKA among them, block apps from reading their pages. Instead of "Forbidden" you now see which site it is and three ways that work: paste the text, save the page as a PDF, or use screenshots. The link stays with the recipe.':
    'Manche Seiten, darunter REWE und EDEKA, lassen Apps ihre Seiten nicht lesen. Statt „Forbidden“ siehst du jetzt, um welche Seite es geht, und drei Wege, die funktionieren: den Text einfügen, die Seite als PDF sichern oder Screenshots verwenden. Der Link bleibt beim Rezept.',
  'Add the iPhone Shortcut with one tap': 'Den iPhone-Kurzbefehl mit einem Tipp hinzufügen',
  'Settings → iPhone Shortcut now has an Add to Shortcuts button. Make your key, copy it, tap the button, and paste the key when the Shortcuts app asks for it. No need to build the Shortcut yourself any more.':
    'Unter Einstellungen → iPhone-Kurzbefehl gibt es jetzt einen Button „Zu Kurzbefehle hinzufügen“. Erstelle deinen Schlüssel, kopiere ihn, tippe auf den Button und füge den Schlüssel ein, wenn die Kurzbefehle-App danach fragt. Den Kurzbefehl selbst zu bauen ist nicht mehr nötig.',
  'Send recipes straight from your photos': 'Rezepte direkt aus deinen Fotos senden',
  'With an iPhone Shortcut you can now send recipes from the Photos app: select one or more pictures, tap Share, then Send to Speisekammer. Several pages become one recipe, or one recipe per picture if you prefer. Set it up once under Settings → iPhone Shortcut.':
    'Mit einem iPhone-Kurzbefehl kannst du jetzt Rezepte aus der Fotos-App senden: ein oder mehrere Bilder auswählen, auf Teilen tippen, dann „Send to Speisekammer“. Mehrere Seiten werden zu einem Rezept – oder zu einem Rezept pro Bild, wenn dir das lieber ist. Einmal einrichten unter Einstellungen → iPhone-Kurzbefehl.',
  'Recipes sent this way are saved straight away. The next time you open the app a banner shows what arrived, each new recipe carries a New badge until you open it, and anything that could not be read is listed with the reason.':
    'So gesendete Rezepte werden sofort gespeichert. Beim nächsten Öffnen der App zeigt ein Banner, was angekommen ist; jedes neue Rezept trägt die Markierung „Neu“, bis du es öffnest, und alles, was nicht gelesen werden konnte, wird mit dem Grund aufgeführt.',
  'Claude does the AI work now, with Gemini standing by':
    'Claude übernimmt jetzt die KI-Arbeit, Gemini steht bereit',
  "Reading recipes from photos, PDFs and web pages, translating, tagging, nutrition and the rest now run on Anthropic's Claude.":
    'Rezepte aus Fotos, PDFs und Webseiten lesen, übersetzen, Tags vergeben, Nährwerte schätzen und alles Weitere läuft jetzt auf Claude von Anthropic.',
  "Photos you take of a cookbook page or a handwritten card go to Claude's strongest model, which reads curved pages and handwriting best. Screenshots are recognised (by what the camera records in a photo, and by the shape of a phone screen) and read by the faster model, since their text is already clean.":
    'Fotos, die du von einer Kochbuchseite oder einer handgeschriebenen Karte machst, gehen an Claudes stärkstes Modell – es liest gewölbte Seiten und Handschrift am besten. Screenshots werden erkannt (an dem, was die Kamera in einem Foto festhält, und an der Form eines Handybildschirms) und vom schnelleren Modell gelesen, weil ihr Text schon sauber ist.',
  "Google's Gemini stays ready behind it: if Claude is busy or unavailable, the same request goes to Gemini straight away, so a problem at one of them no longer stops the app.":
    'Googles Gemini bleibt dahinter in Bereitschaft: Ist Claude ausgelastet oder nicht erreichbar, geht dieselbe Anfrage sofort an Gemini. Ein Problem bei einem der beiden legt die App also nicht mehr lahm.',
  'One set of AI models for everyone': 'Ein Satz KI-Modelle für alle',
  "The AI models are now chosen once, for everyone, by the app's admin. Choosing your own could put a task on a model this app has no allowance for, and then every call to it failed.":
    'Die KI-Modelle werden jetzt einmal für alle festgelegt, vom Admin der App. Bei eigener Wahl konnte eine Aufgabe auf einem Modell landen, für das diese App kein Kontingent hat – und dann schlug jeder Aufruf fehl.',
  'Settings still shows which model each task runs on, and what it actually ran as on your recent calls.':
    'Die Einstellungen zeigen weiterhin, auf welchem Modell jede Aufgabe läuft und als welches Modell sie bei deinen letzten Aufrufen tatsächlich gelaufen ist.',
  'Fewer failed imports when Gemini is busy':
    'Weniger gescheiterte Importe, wenn Gemini ausgelastet ist',
  'Importing a recipe from a photo or a PDF now waits and tries again when the AI model is busy, as every other AI feature already did. Before, a single busy moment made the import fail straight away.':
    'Der Import eines Rezepts aus einem Foto oder PDF wartet jetzt und versucht es erneut, wenn das KI-Modell ausgelastet ist – wie alle anderen KI-Funktionen schon bisher. Vorher ließ ein einziger voller Moment den Import sofort scheitern.',
  'If the chosen model stays busy or has used up its daily allowance, the app now asks the other model instead of giving up. This works for every AI feature.':
    'Bleibt das gewählte Modell ausgelastet oder ist sein Tageskontingent aufgebraucht, fragt die App jetzt das andere Modell, statt aufzugeben. Das gilt für jede KI-Funktion.',
  'Tags, nutrition and translations on the Lite model':
    'Tags, Nährwerte und Übersetzungen auf dem Lite-Modell',
  'If you chose the Lite model for tagging, nutrition or translation, those failed every time: the app asked the model to switch its reasoning off in a way newer Gemini models no longer accept. It now asks each model for the lowest reasoning it offers, and falls back to its default if it refuses.':
    'Wer für Tags, Nährwerte oder Übersetzungen das Lite-Modell gewählt hatte, bekam jedes Mal einen Fehler: Die App bat das Modell, sein Reasoning abzuschalten – auf eine Art, die neuere Gemini-Modelle nicht mehr annehmen. Jetzt fragt sie jedes Modell nach der niedrigsten Reasoning-Stufe, die es anbietet, und nimmt dessen Standard, wenn es ablehnt.',
  'Fixed for iPhone, and clearer recipe cards': 'Repariert fürs iPhone, und klarere Rezeptkarten',
  'On an iPhone the header sat behind the clock and the camera, where a tap goes to the phone instead of the app. That is why its buttons did nothing and looked blurred. It now starts just below them, and so do the close buttons of a recipe, cook mode and the photo viewer, and the notices that pop up. The buttons at the foot of cook mode no longer sit on the home bar.':
    'Auf dem iPhone saß die Kopfleiste hinter Uhr und Kamera, wo ein Tipp beim Telefon landet statt bei der App. Deshalb taten ihre Buttons nichts und sahen unscharf aus. Jetzt beginnt sie knapp darunter – genauso wie die Schließen-Buttons von Rezept, Kochmodus und Fotoansicht und die eingeblendeten Hinweise. Die Buttons unten im Kochmodus liegen nicht mehr auf dem Home-Balken.',
  'The header is also more solid, so a photo scrolling underneath no longer smears behind its buttons.':
    'Die Kopfleiste ist außerdem deckender, sodass ein Foto, das darunter durchscrollt, nicht mehr hinter den Buttons verschmiert.',
  'Each recipe now has a fine edge and a soft shadow, with more room between them, so it is clear where one recipe ends and the next begins.':
    'Jedes Rezept hat jetzt eine feine Kante und einen weichen Schatten, mit mehr Abstand dazwischen – so ist klar, wo ein Rezept endet und das nächste beginnt.',
  'A new look: glass': 'Ein neuer Look: Glas',
  'The tab bar now floats over the page as a glass capsule, and a tinted pill slides to the tab you choose. On a phone the page runs out softly beneath it. The header, the dropdown menus and the small round buttons that sit on photos are glass too.':
    'Die Tableiste schwebt jetzt als Glaskapsel über der Seite, und eine getönte Pille gleitet zu dem Tab, den du wählst. Auf dem Handy läuft die Seite darunter weich aus. Auch die Kopfleiste, die Dropdown-Menüs und die kleinen runden Buttons auf Fotos sind aus Glas.',
  'Everything you can tap now answers: it fades the moment you touch it and recovers when you let go. Buttons and filters also give a little, and the main green buttons get darker instead of paler.':
    'Alles, was du antippen kannst, antwortet jetzt: Es verblasst in dem Moment, in dem du es berührst, und erholt sich, wenn du loslässt. Buttons und Filter geben außerdem ein wenig nach, und die grünen Haupt-Buttons werden dunkler statt blasser.',
  'If your device is set to reduce transparency, the glass becomes solid. If it is set to reduce motion, nothing slides or springs; a tap is still acknowledged by the change in colour.':
    'Ist auf deinem Gerät „Transparenz reduzieren“ eingestellt, wird das Glas deckend. Bei „Bewegung reduzieren“ gleitet und federt nichts; ein Tipp wird trotzdem durch den Farbwechsel bestätigt.',
  'Translating no longer gets stuck': 'Übersetzen bleibt nicht mehr hängen',
  'Opening a recipe could start a translation by itself and lock every language until it finished. A translation now only starts when you choose a language, and while it is being made you can still pick any other language, or the original, to stop it.':
    'Das Öffnen eines Rezepts konnte von selbst eine Übersetzung starten und alle Sprachen sperren, bis sie fertig war. Eine Übersetzung startet jetzt nur noch, wenn du eine Sprache wählst – und während sie entsteht, kannst du weiterhin jede andere Sprache oder das Original wählen, um sie abzubrechen.',
  'A translation that fails, or that you delete, no longer leaves the recipe set to a language it has no text for.':
    'Eine Übersetzung, die fehlschlägt oder die du löschst, lässt das Rezept nicht mehr auf einer Sprache stehen, für die es keinen Text hat.',
  'While you are reading a translation, the language picker now offers "Delete this translation" right there. The menu behind the three dots still lists every stored translation.':
    'Während du eine Übersetzung liest, bietet die Sprachauswahl jetzt direkt „Diese Übersetzung löschen“ an. Das Menü hinter den drei Punkten listet weiterhin jede gespeicherte Übersetzung auf.',
  'Deleting a translation really deletes it': 'Eine Übersetzung löschen löscht sie wirklich',
  'Deleting a translation removed the tick but not the translation: choosing the language again showed the same text as before, and no new one was made until you reloaded the app. A deleted translation is now gone, and choosing the language again makes a fresh one.':
    'Beim Löschen einer Übersetzung verschwand das Häkchen, aber nicht die Übersetzung: Wer die Sprache erneut wählte, sah denselben Text wie zuvor, und bis zum Neuladen der App entstand keine neue. Eine gelöschte Übersetzung ist jetzt weg, und die Sprache erneut zu wählen erzeugt eine frische.',
  'The language picker is tidier. The small crosses on the languages are gone; deleting a translation is rare, so it has moved into the menu behind the three dots.':
    'Die Sprachauswahl ist aufgeräumter. Die kleinen Kreuze an den Sprachen sind weg; eine Übersetzung zu löschen kommt selten vor, deshalb ist es ins Menü hinter den drei Punkten gewandert.',
  'Sending a recipe keeps it open': 'Beim Senden bleibt das Rezept offen',
  'When you send a recipe to a friend, the recipe now stays open behind the email form. Before, it closed as soon as the form appeared, so after sending or cancelling you were back in the list and had to find the recipe again.':
    'Wenn du ein Rezept an jemanden sendest, bleibt es jetzt hinter dem E-Mail-Formular geöffnet. Bisher schloss es sich, sobald das Formular erschien – nach dem Senden oder Abbrechen warst du wieder in der Liste und musstest das Rezept neu suchen.',
  'Translations keep their steps': 'Übersetzungen behalten ihre Schritte',
  'A translated recipe could come back with several steps run together into one point. Each step is now translated on its own, and a translation whose number of steps does not match the recipe is thrown away and asked for again instead of being saved.':
    'Ein übersetztes Rezept konnte mit mehreren Schritten zurückkommen, die zu einem einzigen Punkt zusammengezogen waren. Jeder Schritt wird jetzt einzeln übersetzt, und eine Übersetzung, deren Schrittzahl nicht zum Rezept passt, wird verworfen und neu angefordert, statt gespeichert zu werden.',
  'A translation saved before this fix stays as it is. To correct one, open the language menu on that recipe, delete the language, and choose it again.':
    'Eine Übersetzung, die vor dieser Korrektur gespeichert wurde, bleibt, wie sie ist. Um eine zu korrigieren, öffne das Sprachmenü des Rezepts, lösche die Sprache und wähle sie erneut.',
  'Fix for a page that kept reloading': 'Korrektur für eine Seite, die sich ständig neu lud',
  'On some browsers the app could reload itself over and over, flickering and impossible to use. That was a fault in an earlier fix: when a part of the app would not load, it reloaded the page to recover — and then did so again on every reload. It now reloads once at most.':
    'In manchen Browsern konnte sich die App immer wieder selbst neu laden – flackernd und unbenutzbar. Das war ein Fehler in einer früheren Korrektur: Wenn ein Teil der App nicht laden wollte, lud sie die Seite neu, um sich zu erholen – und tat das dann bei jedem Neuladen wieder. Jetzt lädt sie höchstens einmal neu.',
  'If part of the app still cannot be loaded after that, you now get a message that says so, with a button to reload and one to reset the saved app files, instead of a blank or flickering page.':
    'Lässt sich ein Teil der App danach immer noch nicht laden, bekommst du jetzt eine Meldung, die das sagt – mit einem Button zum Neuladen und einem zum Zurücksetzen der gespeicherten App-Dateien – statt einer leeren oder flackernden Seite.',
  'Paste a recipe as text': 'Ein Rezept als Text einfügen',
  'Adding a recipe has a fourth way in: Text. Paste a recipe from a chat message, a note or another app — ingredients and steps in any order — and it is sorted into the form for you to check, in the language it was written in.':
    'Rezepte hinzufügen hat einen vierten Weg: Text. Füge ein Rezept aus einer Chatnachricht, einer Notiz oder einer anderen App ein – Zutaten und Schritte in beliebiger Reihenfolge –, und es wird für dich ins Formular einsortiert, zum Prüfen und in der Sprache, in der es geschrieben wurde.',
  'If what you pasted turns out not to be a recipe, you are told so instead of getting an invented one, and your text stays in the box.':
    'Stellt sich heraus, dass dein eingefügter Text kein Rezept ist, erfährst du das, statt ein erfundenes zu bekommen, und dein Text bleibt im Feld stehen.',
  'Translations that come out wrong are no longer kept':
    'Missratene Übersetzungen werden nicht mehr behalten',
  'A translation could come back with stray text from the AI in the middle of the title, and was saved like that — so the recipe stayed broken in that language until you deleted it. Such a result is now thrown away and asked for again, and if the second try is no better you get a message instead of a damaged recipe.':
    'Eine Übersetzung konnte mit verirrtem Text der KI mitten im Titel zurückkommen und wurde so gespeichert – das Rezept blieb in dieser Sprache kaputt, bis du sie gelöscht hast. Ein solches Ergebnis wird jetzt verworfen und neu angefordert, und wenn der zweite Versuch nicht besser ist, bekommst du eine Meldung statt eines beschädigten Rezepts.',
  'Tags and nutrition appear sooner after you save a recipe.':
    'Tags und Nährwerte erscheinen schneller, nachdem du ein Rezept gespeichert hast.',
  'Fixes for a blank page and for deleting translations':
    'Korrekturen für eine leere Seite und fürs Löschen von Übersetzungen',
  'After an update, the app could open as a blank white page on a device that still had the previous version cached — it now notices and reloads itself once.':
    'Nach einem Update konnte sich die App auf einem Gerät, das noch die vorherige Version im Cache hatte, als leere weiße Seite öffnen – sie bemerkt das jetzt und lädt sich einmal neu.',
  'A translation of the recipe’s own original language could not be deleted, which was exactly the one you would want to remove when it came out wrong.':
    'Eine Übersetzung in die Originalsprache des Rezepts ließ sich nicht löschen – genau die, die man entfernen möchte, wenn sie missraten ist.',
  'Better shared links, and a fix for translation':
    'Bessere geteilte Links und eine Korrektur fürs Übersetzen',
  'Translating a recipe from a connected account used to fail outright. It now works — the check behind it was asking whether you owned the recipe rather than whether you could see it.':
    'Ein Rezept aus einem verknüpften Konto zu übersetzen schlug bisher glatt fehl. Jetzt funktioniert es – die Prüfung dahinter fragte, ob dir das Rezept gehört, statt ob du es sehen darfst.',
  'A shared link pasted into WhatsApp, Slack or a message now shows the recipe’s name and photo instead of a bare address. Shared recipes are kept out of search engines.':
    'Ein geteilter Link, den du in WhatsApp, Slack oder eine Nachricht einfügst, zeigt jetzt Namen und Foto des Rezepts statt einer nackten Adresse. Geteilte Rezepte bleiben aus Suchmaschinen heraus.',
  'Guests can now see all of a recipe’s photos, its nutrition, switch between any languages you had already translated it into, and flip between °C and °F.':
    'Gäste sehen jetzt alle Fotos eines Rezepts und seine Nährwerte, können zwischen allen Sprachen wechseln, in die du es schon übersetzt hattest, und zwischen °C und °F umschalten.',
  'Saving a shared recipe as a PDF now names the file after the recipe.':
    'Wer ein geteiltes Rezept als PDF sichert, bekommt jetzt eine Datei, die nach dem Rezept benannt ist.',
  'Recipes with a live public link are marked in your list, and there is a new "Shared" filter to see them all at once.':
    'Rezepte mit aktivem öffentlichem Link sind in deiner Liste markiert, und ein neuer Filter „Geteilt“ zeigt sie alle auf einmal.',
  'Polish is no longer offered as a translation language.':
    'Polnisch wird nicht mehr als Übersetzungssprache angeboten.',
  'The language picker now ticks the languages a recipe has already been translated into — those open instantly and cost nothing — and lets you delete any of them you no longer want.':
    'Die Sprachauswahl hakt jetzt die Sprachen ab, in die ein Rezept schon übersetzt wurde – die öffnen sich sofort und kosten nichts –, und du kannst jede löschen, die du nicht mehr brauchst.',
  'The options menu behind the three dots no longer runs off the side of the screen on a narrow phone, where half its labels used to be cut off.':
    'Das Optionsmenü hinter den drei Punkten ragt auf einem schmalen Handy nicht mehr seitlich aus dem Bildschirm, wo bisher die Hälfte der Einträge abgeschnitten war.',
  'Added to your home screen, the app now shows its own key symbol on the deep green of the app itself — and is called Speisekammer, not the old name it had kept there.':
    'Auf dem Home-Bildschirm zeigt die App jetzt ihr eigenes Schlüsselsymbol auf dem tiefen Grün der App – und heißt Speisekammer, nicht mehr so wie früher.',
  'Share a recipe with someone who has no account':
    'Ein Rezept mit jemandem teilen, der kein Konto hat',
  'Open a recipe, choose "Create public link", and send it to anyone — they can read the whole recipe without signing up or installing anything.':
    'Öffne ein Rezept, wähle „Öffentlichen Link erstellen“ und schick ihn an wen du willst – das ganze Rezept lässt sich lesen, ohne Anmeldung und ohne etwas zu installieren.',
  'They can change the servings and the amounts follow, step through cook mode with its timers, and print or save it as a PDF.':
    'Gäste können die Portionen ändern, und die Mengen passen sich an; sie können den Kochmodus mit seinen Timern durchgehen und das Rezept drucken oder als PDF sichern.',
  'Sharing is per recipe and off until you turn it on. "Stop sharing" takes the link down again, and anyone still holding it sees nothing.':
    'Geteilt wird pro Rezept, und erst, wenn du es einschaltest. „Freigabe beenden“ nimmt den Link wieder vom Netz, und wer ihn noch hat, sieht nichts mehr.',
  'Your private notes and ratings are never part of a shared link, even though they sit on the same recipe.':
    'Deine privaten Notizen und Bewertungen sind nie Teil eines geteilten Links, obwohl sie am selben Rezept hängen.',
  'The old "Copy share link" button handed out a link that only worked for people who already had an account; it now creates a link that genuinely works for anyone.':
    'Der alte Button „Link kopieren“ gab einen Link heraus, der nur für Leute mit Konto funktionierte; jetzt entsteht ein Link, der wirklich für alle funktioniert.',
  'Cook mode now fills the screen on a laptop or desktop again, instead of being squeezed into a narrow column.':
    'Der Kochmodus füllt auf Laptop und Desktop wieder den ganzen Bildschirm, statt in eine schmale Spalte gequetscht zu sein.',
  'A shared link now also introduces the app to whoever opens it, with a new "About" page at /about listing everything it can do — reachable from the sign-in screen too.':
    'Ein geteilter Link stellt die App jetzt auch allen vor, die ihn öffnen – mit einer neuen Seite „Über“ unter /about, die alles auflistet, was sie kann. Erreichbar ist sie auch von der Anmeldeseite.',
  'The app goes by one name everywhere now: Speisekammer, including the browser tab and the installed app on your phone.':
    'Die App trägt jetzt überall denselben Namen: Speisekammer – auch im Browser-Tab und als installierte App auf deinem Handy.',
  'Shared pages follow your device’s light or dark setting, which they previously ignored.':
    'Geteilte Seiten folgen der Hell- oder Dunkel-Einstellung deines Geräts, die sie bisher ignoriert haben.',
  "Moved to Google's Gemini 4 models": 'Umzug auf Googles Gemini-4-Modelle',
  'Recipe extraction, tagging and the rest now run on Gemini 4, the generation that replaced the models this app was using.':
    'Rezepte auslesen, Tags vergeben und alles Weitere läuft jetzt auf Gemini 4, der Generation, die die bisher genutzten Modelle abgelöst hat.',
  'The old model tier had been returning "high demand" errors; the new one is answering normally.':
    'Die alte Modellstufe hatte Fehler wegen „hoher Nachfrage“ gemeldet; die neue antwortet normal.',
  "A failed AI request now explains itself instead of showing Google's raw error, and says when the problem is ours rather than your recipe.":
    'Eine gescheiterte KI-Anfrage erklärt sich jetzt selbst, statt Googles rohen Fehler zu zeigen, und sagt, wenn das Problem bei uns liegt und nicht an deinem Rezept.',
  'Requests that fail because the service is briefly busy are retried automatically — previously that only worked for the quick tasks, never for recipe extraction.':
    'Anfragen, die scheitern, weil der Dienst kurz ausgelastet ist, werden automatisch wiederholt – bisher klappte das nur bei den schnellen Aufgaben, nie beim Auslesen von Rezepten.',
  'Ratings you each own, and a faster brain':
    'Bewertungen, die jedem selbst gehören, und ein schnelleres Gehirn',
  'You and anyone you are connected with can now rate the same recipe separately. Your stars are yours; theirs appear underneath.':
    'Du und alle, mit denen du verknüpft bist, könnt dasselbe Rezept jetzt getrennt bewerten. Deine Sterne gehören dir; die der anderen stehen darunter.',
  'Filtering your recipes by a connected person actually works. Picking someone used to leave every recipe on screen.':
    'Die Rezepte nach einer verknüpften Person zu filtern funktioniert jetzt wirklich. Bisher blieben bei der Auswahl alle Rezepte stehen.',
  'Each AI task can run on its own model. Put tagging and shopping lists on the cheap one and keep extraction on the capable one, in Settings.':
    'Jede KI-Aufgabe kann auf einem eigenen Modell laufen. Leg in den Einstellungen Tags und Einkaufslisten auf das günstige und lass das Auslesen auf dem leistungsfähigen.',
  'Settings can be saved again. Changing your model or temperature unit had been silently failing.':
    'Einstellungen lassen sich wieder speichern. Das Ändern des Modells oder der Temperatureinheit war stillschweigend gescheitert.',
  'Recipe extraction now uses Google’s current Gemini release automatically, so it keeps improving without an update.':
    'Das Auslesen von Rezepten nutzt jetzt automatisch Googles aktuelle Gemini-Version und wird so ohne Update immer besser.',
  'AI requests retry themselves when Google is briefly overloaded, instead of showing you an error.':
    'KI-Anfragen wiederholen sich selbst, wenn Google kurz überlastet ist, statt dir einen Fehler zu zeigen.',
  'The notes field no longer calls itself “Personal”. It now says who can actually read it.':
    'Das Notizfeld nennt sich nicht mehr „Persönlich“. Es sagt jetzt, wer es tatsächlich lesen kann.',
  'Installed app on a phone: new versions arrive on their own rather than needing a reinstall.':
    'Installierte App auf dem Handy: Neue Versionen kommen von selbst an, ohne Neuinstallation.',

  // 2026-12-20
  'Speisekammer now speaks German': 'Speisekammer spricht jetzt Deutsch',
  'The whole app is available in German as well as English. It follows the language of your phone or computer.':
    'Die ganze App gibt es jetzt auf Deutsch und Englisch, passend zur Sprache deines Handys oder Computers.',
  'To choose yourself, open Settings → General → Language. The choice is kept on that device.':
    'Wenn du selbst wählen möchtest: Einstellungen → Allgemein → Sprache. Die Wahl wird auf dem jeweiligen Gerät gespeichert.',
  'Your recipes stay in the language they were written in; translating a recipe works as before.':
    'Deine Rezepte bleiben in der Sprache, in der sie geschrieben wurden; ein Rezept übersetzen kannst du wie bisher.',
  'Search words and questions for existing recipes': 'Suchwörter und Fragen für vorhandene Rezepte',
  'New recipes get German and English search words when they are tagged, so “eggs” finds “Eier”, three questions that fit the dish for “Ask about this recipe”, and, for its drawing, a sentence on how the dish looks and what to draw beside it. Recipes saved before that lack them. This adds what is missing: one small AI call per recipe, outside the daily limit. Tags are not changed.':
    'Neue Rezepte bekommen beim Taggen deutsche und englische Suchwörter, damit „eggs“ auch „Eier“ findet, drei passende Fragen für „Frag zu diesem Rezept“ und für die Zeichnung einen Satz dazu, wie das Gericht aussieht, und was daneben liegen soll. Ältere Rezepte haben das nicht. Das hier ergänzt, was fehlt: ein kleiner KI-Aufruf pro Rezept, außerhalb des Tageslimits. Tags werden nicht geändert.',
  'Add search words and questions': 'Suchwörter und Fragen ergänzen',
  'Stop': 'Stopp',
  'Working…': 'Läuft…',
  'Done. {added} added; every recipe has search words and questions.': 'Fertig. {added} ergänzt; jedes Rezept hat Suchwörter und Fragen.',
  '{added} added, {remaining} left.': '{added} ergänzt, {remaining} übrig.',
  '{failed} could not be read.': '{failed} konnten nicht gelesen werden.',
  'What existing recipes make': 'Was vorhandene Rezepte ergeben',
  'A recipe now says what its number counts: servings, pieces, a loaf, a cake, a tray or jars. Recipes saved before that were all read as servings, so cookies said “50 servings” and a cake often had no number. This reads the likely ones again (baked, no number, or more than 8): one small AI call per recipe, outside the daily limit. A recipe that stays in servings keeps its number; where the number changes, the nutrition is estimated again.':
    'Ein Rezept sagt jetzt, was seine Zahl zählt: Portionen, Stück, ein Brot, einen Kuchen, ein Blech oder Gläser. Ältere Rezepte wurden alle als Portionen gelesen, deshalb standen bei Plätzchen „50 Portionen“ und bei einem Kuchen oft gar keine Zahl. Das hier liest die wahrscheinlichen noch einmal (Gebackenes, ohne Zahl oder mehr als 8): ein kleiner KI-Aufruf pro Rezept, außerhalb des Tageslimits. Ein Rezept, das bei Portionen bleibt, behält seine Zahl; wo sich die Zahl ändert, werden die Nährwerte neu geschätzt.',
  'Check what recipes make': 'Prüfen, was Rezepte ergeben',
  'Done. {done} checked, {changed} now counted in something other than servings.': 'Fertig. {done} geprüft, {changed} zählen jetzt nicht mehr in Portionen.',
  '{done} checked, {changed} changed, {remaining} left.': '{done} geprüft, {changed} geändert, {remaining} übrig.',
  'Nothing to check: every likely recipe has its unit.': 'Nichts zu prüfen: Jedes infrage kommende Rezept hat seine Einheit.',
  'Search in German and English, and a roomier top bar': 'Suche auf Deutsch und Englisch, und eine luftigere obere Leiste',
  'Search finds recipes in both languages: “eggs” finds a recipe with “Eier”, and “Kartoffeln” one with “potatoes”. New recipes get this at once; older ones as soon as they have been updated.':
    'Die Suche findet Rezepte in beiden Sprachen: „eggs“ findet ein Rezept mit „Eier“ und „Kartoffeln“ eines mit „potatoes“. Neue Rezepte können das sofort, ältere, sobald sie aktualisiert wurden.',
  'A recipe you have translated is also found by the words of its translation, in any language.':
    'Ein Rezept, das du übersetzt hast, wird auch über die Wörter seiner Übersetzung gefunden, in jeder Sprache.',
  'Tags are found by their German names too: “vegetarisch” finds Vegetarian.':
    'Tags werden auch über ihre deutschen Namen gefunden: „vegetarisch“ findet Vegetarian.',
  'The top bar has a larger name and an Add button that says what it does.':
    'Die obere Leiste hat einen größeren Namen und eine Taste „Neu“, die sagt, was sie tut.',
  'The account sheet opens straight with your name, and the Inbox no longer carries a “Back” link: the first tab is the way back.':
    'Das Konto-Menü beginnt direkt mit deinem Namen, und in der Inbox gibt es keinen „Zurück“-Link mehr: Der erste Tab führt zurück.',
  '“What can I cook?” on a phone': '„Was kann ich kochen?“ auf dem Handy',
  'The suggestions fit the screen: long recipe names are cut short instead of running off the edge, and each shows two lines of ingredients.':
    'Die Vorschläge passen auf den Bildschirm: Lange Rezeptnamen werden gekürzt, statt über den Rand zu laufen, und jeder zeigt zwei Zeilen Zutaten.',
  'Suggested recipes appear in the language you last read them in, like in your recipe list.':
    'Vorgeschlagene Rezepte erscheinen in der Sprache, in der du sie zuletzt gelesen hast, wie in deiner Rezeptliste.',
  'When the keyboard opens, the sheet stays attached and sits on top of it instead of jumping to the middle of the screen.':
    'Wenn die Tastatur aufgeht, bleibt das Fenster direkt über ihr, statt in die Mitte des Bildschirms zu springen.',
  'First steps, for someone new': 'Erste Schritte für alle, die neu sind',
  'A short guide shows a new person the first four things: putting the app on the Home Screen, adding a recipe, setting up the iPhone Shortcuts, and where cooking, planning and shopping are.':
    'Eine kurze Anleitung zeigt die ersten vier Dinge: die App auf den Home-Bildschirm legen, ein Rezept hinzufügen, die iPhone-Kurzbefehle einrichten und wo Kochen, Plan und Einkauf zu finden sind.',
  'A finer S on the jar': 'Ein feineres S auf dem Glas',
  'The S on the logo is now drawn like a pen-written letter, with a heavy stroke through the middle and fine curves. To see it on your Home Screen, remove the app there and add it again.':
    'Das S im Logo ist jetzt wie mit der Feder geschrieben, mit kräftigem Mittelstrich und feinen Bögen. Damit du es auch auf dem Home-Bildschirm siehst, entferne die App dort und füge sie neu hinzu.',
  'The Vault is now called Recipes': 'Der Vault heißt jetzt Rezepte',
  'Recipes in parts: dough, filling, sauce': 'Rezepte in Teilen: Teig, Füllung, Soße',
  'When a recipe is made in parts, its ingredients are now listed under a heading per part, such as "Teig" and "Füllung", in the recipe, in cook mode and when printed.':
    'Besteht ein Rezept aus mehreren Teilen, stehen die Zutaten jetzt unter einer Überschrift pro Teil, etwa „Teig“ und „Füllung“: im Rezept, im Koch- und Backmodus und auf dem Ausdruck.',
  'In cook mode a step for the filling shows the filling\'s butter, not the dough\'s too; where it is not obvious, the part is written next to the ingredient.':
    'Im Koch- und Backmodus zeigt ein Schritt für die Füllung die Butter der Füllung, nicht auch die des Teigs. Wo es nicht eindeutig ist, steht der Teil neben der Zutat.',
  'New recipes are read in parts when the source has them. In the editor you can give each ingredient its part yourself. Saved recipes whose notes said "für den Teig" or "für die Füllung" have been divided up the same way.':
    'Neue Rezepte werden in Teilen eingelesen, wenn die Quelle welche hat. Im Editor kannst du jeder Zutat ihren Teil auch selbst geben. Gespeicherte Rezepte, bei denen „für den Teig“ oder „für die Füllung“ in den Hinweisen stand, sind schon so aufgeteilt.',
  'Recipes open full screen on the phone': 'Rezepte öffnen sich auf dem Handy im Vollbild',
  'On a phone a recipe now fills the whole screen instead of floating as a card over the list, so there is more room for the recipe itself.':
    'Auf dem Handy füllt ein Rezept jetzt den ganzen Bildschirm, statt als Karte über der Liste zu liegen. So hat das Rezept selbst mehr Platz.',
  'Pull it down from the top to close it, or tap ✕. On a computer nothing changes.':
    'Zum Schließen ziehst du es von oben nach unten oder tippst auf ✕. Am Computer bleibt alles wie bisher.',
  'The shopping list knows your pantry': 'Die Einkaufsliste kennt deinen Vorrat',
  'When the list is made from your meals, what your pantry already holds is set apart under "In your pantry", even when the names differ ("Mehl" in the pantry, "500 g flour" in a recipe).':
    'Wenn die Liste aus deinen Gerichten entsteht, steht, was dein Vorrat schon hat, gesondert unter „Im Vorrat“, auch wenn die Namen nicht gleich sind („Mehl“ im Vorrat, „500 g Weizenmehl“ im Rezept).',
  'The pantry has no amounts, so nothing is dropped: if you need more, tap "Buy after all" and it goes back on the list.':
    'Der Vorrat kennt keine Mengen, deshalb fällt nichts weg: Brauchst du mehr, tipp auf „Doch kaufen“, und es kommt wieder auf die Liste.',
  'The list is now written in the app\'s language, aisles included, whatever language the recipes are in. A list made before stays as it is until you update it.':
    'Die Liste steht jetzt in der Sprache der App, die Gänge eingeschlossen, egal in welcher Sprache die Rezepte sind. Eine schon erstellte Liste bleibt, bis du sie aktualisierst.',
  'The plan, made for the phone': 'Der Plan, gemacht fürs Handy',
  'On a phone each day of the plan is now a short list: every dish on a line of its own with its whole name, and a button for each meal still empty.':
    'Auf dem Handy ist jeder Tag im Plan jetzt eine kurze Liste: jedes Gericht in einer eigenen Zeile mit seinem ganzen Namen, und ein Knopf für jede Mahlzeit, die noch frei ist.',
  'To take a dish off the plan, swipe it to the left or use its ⋯ menu. For a few seconds you can still bring it back with Undo.':
    'Um ein Gericht aus dem Plan zu nehmen, wisch es nach links oder nutze sein ⋯-Menü. Ein paar Sekunden lang kannst du es mit „Rückgängig“ zurückholen.',
  "The right dates under What's new": 'Die richtigen Daten bei den Neuigkeiten',
  'Each entry here now shows the day it came out. Some showed dates that had not happened yet.':
    'Jeder Eintrag hier zeigt jetzt den Tag, an dem er erschienen ist. Manche zeigten ein Datum, das noch gar nicht war.',
  'Planning a meal on the phone': 'Einplanen auf dem Handy',
  'Choosing a recipe for the plan no longer brings up the keyboard straight away: the list is in view, and the keyboard comes when you tap the search field.':
    'Beim Auswählen eines Rezepts für den Plan springt nicht mehr sofort die Tastatur hoch: Die Liste ist zu sehen, und die Tastatur kommt erst, wenn du ins Suchfeld tippst.',
  'Recipes tagged for the meal come first, for breakfast those tagged Breakfast, with your favourites at the top. All other recipes follow below.':
    'Rezepte, die zur Mahlzeit passen, stehen oben, beim Frühstück also die mit dem Tag Frühstück, deine Favoriten zuerst. Alle anderen Rezepte folgen darunter.',
  'The list now holds all your recipes and searches all of them, whatever is filtered in your recipe list.':
    'Die Liste enthält jetzt alle deine Rezepte und durchsucht sie alle, egal was in deiner Rezeptliste gerade gefiltert ist.',
  'Editing a recipe brings you back to the recipe afterwards, not to the list.':
    'Nach dem Bearbeiten eines Rezepts bist du wieder beim Rezept, nicht in der Liste.',
  'Panels you can pull away': 'Fenster zum Wegziehen',
  'On a phone, every panel that rises from the bottom can now be pulled down anywhere to close it, once you are at its top. Further down, pulling scrolls back up as before.':
    'Auf dem Handy lässt sich jetzt jedes Fenster, das von unten hochkommt, an beliebiger Stelle nach unten wegziehen, sobald du ganz oben bist. Weiter unten scrollt Ziehen wie bisher zurück nach oben.',
  'The title and the ✕ stay in place while you scroll, so you no longer have to scroll back up to close a long answer.':
    'Titel und ✕ bleiben beim Scrollen stehen, du musst also nicht mehr zurückscrollen, um eine lange Antwort zu schließen.',
  'Ask about a recipe': 'Fragen zum Rezept',
  'Under the ingredients of every recipe there is now "Ask about this recipe". Missing an ingredient, only have it frozen, a step went wrong? Ask, and the AI answers for this recipe and the servings you have set.':
    'Unter den Zutaten jedes Rezepts steht jetzt „Frag zu diesem Rezept“. Fehlt eine Zutat, hast du sie nur gefroren, ist ein Schritt schiefgegangen? Frag einfach, und die KI antwortet für genau dieses Rezept und die eingestellten Portionen.',
  'You can ask follow-up questions. The conversation is not saved: it is gone when you close the recipe. Each question counts as one AI call.':
    'Du kannst nachfragen. Das Gespräch wird nicht gespeichert: Es ist weg, sobald du das Rezept schließt. Jede Frage zählt als ein KI-Aufruf.',
  'Invitations that say whose they are': 'Einladungen, die sagen, für wen sie sind',
  'When you choose a password from an invitation or a reset email, the form now shows the email address it is for.':
    'Wenn du über eine Einladung oder eine Mail zum Zurücksetzen ein Passwort wählst, zeigt das Formular jetzt, für welche E-Mail-Adresse es ist.',
  'If your phone cannot reach the server for a moment, the app says so instead of calling the link expired, and you can simply try again.':
    'Erreicht dein Handy den Server kurz nicht, sagt die App das, statt den Link für abgelaufen zu erklären, und du kannst es einfach noch einmal versuchen.',
  'Bake, not cook': 'Backen statt Kochen',
  'A recipe tagged Baking, such as a cake, now has a Bake button in place of Cook. The step-by-step mode behind it is the same.':
    'Ein Rezept mit dem Tag Backen, zum Beispiel ein Kuchen, hat jetzt den Button „Backen“ statt „Kochen“. Dahinter steckt derselbe Schritt-für-Schritt-Modus.',
  'The first tab says what is in it: Recipes. A vault no longer fitted an app named after a pantry, with a jar for a logo.':
    'Der erste Tab sagt jetzt, was drin ist: Rezepte. Ein Tresor passte nicht mehr zu einer App, die Speisekammer heißt und ein Einmachglas als Logo hat.',
  'Nothing has moved. Wherever the app said “your vault”, it now says “your recipes”.':
    'Es ist alles am selben Platz. Wo bisher „dein Vault“ stand, steht jetzt „deine Rezepte“.',
  'It opens once by itself while you have no recipes yet, and is always under your account as “First steps”.':
    'Die Anleitung erscheint einmal von selbst, solange du noch keine Rezepte hast, und steht immer in deinem Konto unter „Erste Schritte“.',
  'The About page has a Back button, lists sharing before planning, and describes connecting accounts as opening your recipes to friends.':
    'Die Über-Seite hat einen Zurück-Knopf, nennt Teilen vor Planen und beschreibt das Verbinden von Konten als Teilen deiner Rezepte mit Freunden.',
  'Shared recipes look like the app': 'Geteilte Rezepte sehen aus wie in der App',
  'The page behind a public link is drawn like a recipe inside the app, and fits a phone: the title no longer pushes Cook and Print off the edge.':
    'Die Seite hinter einem öffentlichen Link sieht aus wie ein Rezept in der App und passt aufs Handy: Der Titel schiebt Kochen und Drucken nicht mehr über den Rand.',
  'Long ingredient amounts wrap inside the table instead of pushing the names off the side, in the app too.':
    'Lange Mengenangaben brechen in der Tabelle um, statt die Zutaten über den Rand zu schieben, auch in der App.',
  'A new logo': 'Ein neues Logo',
  'Speisekammer has a new mark: a preserving jar with an S on it, in place of the key. You will see it in the app, in the browser tab and, after adding the app to your Home Screen again, as its icon.':
    'Speisekammer hat ein neues Zeichen: ein Einmachglas mit einem S darauf, anstelle des Schlüssels. Du siehst es in der App, im Browser-Tab und, wenn du die App neu zum Home-Bildschirm hinzufügst, als ihr Symbol.',
  // Admin → Prompts (AdminPrompts, src/lib/promptLabels.ts)
  'Prompts': 'Prompts',
  'The exact text each task sends to the AI, with the model it runs on. Highlighted «…» marks what the app fills in: the recipe, the page, what the person typed. Temperatures are shown in °C; someone who chose °F gets °F. Prompts are changed in the code (api/_lib/prompts.ts), not here.':
    'Der genaue Text, den jede Aufgabe an die KI schickt, mit dem Modell, auf dem sie läuft. Markiertes «…» ist, was die App einsetzt: das Rezept, die Seite, was jemand eingegeben hat. Temperaturen stehen in °C; wer °F gewählt hat, bekommt °F. Geändert werden Prompts im Code (api/_lib/prompts.ts), nicht hier.',
  'The prompts could not be loaded.': 'Die Prompts konnten nicht geladen werden.',
  'Model of the call it repairs': 'Modell des Aufrufs, den er repariert',
  'Every model': 'Jedes Modell',
  'reasoning lowered': 'Reasoning gesenkt',
  'Logged as': 'Protokolliert als',
  '{n} characters': '{n} Zeichen',
  'Recipe from a web page': 'Rezept von einer Webseite',
  'A link pasted in the app, a page sent from Safari, or a link shared from another app.': 'Ein in der App eingefügter Link, eine Seite aus Safari oder ein aus einer anderen App geteilter Link.',
  'Recipe from a photo or screenshot': 'Rezept aus einem Foto oder Screenshot',
  'One picture. A camera photo runs as "Photographed pages", a screenshot as "Recipe extraction".': 'Ein Bild. Ein Kamerafoto läuft als „Fotografierte Seiten“, ein Screenshot als „Rezept einlesen“.',
  'Recipe from several pictures': 'Rezept aus mehreren Bildern',
  'Several pictures of one recipe, read together. Shown here for three.': 'Mehrere Bilder eines Rezepts, zusammen gelesen. Hier für drei gezeigt.',
  'A PDF chosen in the add form.': 'Eine im Hinzufügen-Formular gewählte PDF.',
  'Text pasted in the add form.': 'Im Hinzufügen-Formular eingefügter Text.',
  'Tags and search words': 'Tags und Suchwörter',
  'After every save, and for Admin → System → Add search words and questions.': 'Nach jedem Speichern und für Admin → System → Suchwörter und Fragen ergänzen.',
  'Nutrition estimate': 'Nährwert-Schätzung',
  'After every save.': 'Nach jedem Speichern.',
  'Choosing a language a recipe has no translation in yet.': 'Wenn eine Sprache gewählt wird, in der es noch keine Übersetzung des Rezepts gibt.',
  'A question about the open recipe, with the conversation so far. Shown for an app in German: the answer is written in the app\'s language.': 'Eine Frage zum offenen Rezept, mit dem bisherigen Gespräch. Gezeigt für eine App auf Deutsch: Die Antwort kommt in der Sprache der App.',
  'Changing the servings of a recipe.': 'Wenn die Portionen eines Rezepts geändert werden.',
  'Making the list from the meals ticked on the shopping page, with the pantry.': 'Die Liste aus den auf der Einkaufsseite angehakten Gerichten, mit dem Vorrat.',
  'The ingredients a person typed and up to 30 of their recipes.': 'Die eingegebenen Zutaten und bis zu 30 der eigenen Rezepte.',
  'Only when the admin has chosen an image model in Admin → System: one style of a scene at once, when a person waits for it, and the other styles through Batch mode.':
    'Nur wenn unter Admin → System ein Bildmodell gewählt ist: ein Stil einer Szene sofort, wenn jemand darauf wartet, die anderen Stile über den Batch-Modus.',
  'Picture: Baroque': 'Bild: Barock',
  'Picture: Impressionism': 'Bild: Impressionismus',
  'Picture: Post-Impressionism': 'Bild: Postimpressionismus',
  'Picture: Cubism': 'Bild: Kubismus',
  'Picture: Pop Art · Frosting': 'Bild: Pop Art · Zuckerguss',
  'Picture: Pop Art · Screen print': 'Bild: Pop Art · Siebdruck',
  'Picture: Pop Art · Sculpture': 'Bild: Pop Art · Skulptur',
  'Picture: Modern · Abstract': 'Bild: Moderne · Abstrakt',
  'Picture: Modern · Illustration': 'Bild: Moderne · Illustration',
  'Scene of a picture': 'Szene eines Bildes',
  'Before a new scene is painted: where and how the dish is seen, with a title, from a direction picked per recipe.': 'Bevor eine neue Szene gemalt wird: wo und wie das Gericht zu sehen ist, mit Titel, nach einer Richtung, die pro Rezept gewählt wird.',
  'Creative picture': 'Kreativ-Bild',
  'Before a Creative picture is painted: a free picture text for the dish. The fixed ending about text and format is added afterwards.': 'Bevor ein Kreativ-Bild gemalt wird: ein freier Bildtext für das Gericht. Der feste Schluss zu Text und Format wird danach angehängt.',
  'What a recipe makes': 'Was ein Rezept ergibt',
  'Only for Admin → System → Check what recipes make: recipes saved before the unit existed.':
    'Nur für Admin → System → Prüfen, was Rezepte ergeben: Rezepte, die gespeichert wurden, bevor es die Einheit gab.',
  'How the dish looks': 'So sieht das Gericht aus',
  'Drawn beside it:': 'Daneben gezeichnet:',
  'not chosen yet': 'noch nicht gewählt',
  'nothing': 'nichts',
  'Not written yet: Admin → System → Add search words and questions adds it.': 'Noch nicht geschrieben: Admin → System → Suchwörter und Fragen ergänzen holt das nach.',
  'The AI gave no description for this recipe.': 'Die KI hat für dieses Rezept keine Beschreibung geliefert.',
  // A recipe's scenes and the prompt of each picture (migration 0093)
  'Scenes': 'Szenen',
  'No scenes yet.': 'Noch keine Szenen.',
  'Direction:': 'Richtung:',
  'A drawing made before scenes existed: its setting was picked by the recipe\'s id.': 'Eine Zeichnung aus der Zeit vor den Szenen: Die Umgebung wurde nach der ID des Rezepts gewählt.',
  'Its prompt was not kept.': 'Sein Prompt wurde nicht aufbewahrt.',
  'Copy prompt': 'Prompt kopieren',
  'Does the cover show the dish?': 'Zeigt das Titelbild das Gericht?',
  'Before a drawing is made: sent with a recipe\'s own photo, which may be a cookbook page or a handwritten card.': 'Bevor gezeichnet wird: mit dem eigenen Foto eines Rezepts gesendet, das eine Kochbuchseite oder ein handgeschriebener Zettel sein kann.',
  // Pictures of dishes (SketchBackfill, migrations 0085 and 0093)
  'Pictures of dishes': 'Bilder von Gerichten',
  'A recipe without a photo of the dish, or whose owner chose its painting over the photo, shows a painting of the dish. Each scene is painted in every style through Gemini\'s Batch mode: half the price, finished within a day. Image models have no free allowance: the Gemini key needs billing. Off until a model is chosen.':
    'Ein Rezept ohne Foto des Gerichts, oder bei dem das Gemälde dem Foto vorgezogen wurde, zeigt ein Gemälde des Gerichts. Jede Szene wird über den Batch-Modus von Gemini in jedem Stil gemalt: zum halben Preis, fertig innerhalb eines Tages. Bildmodelle haben kein kostenloses Kontingent: Der Gemini-Schlüssel braucht eine Abrechnung. Aus, bis ein Modell gewählt ist.',
  'Image model': 'Bildmodell',
  'Default style for everyone who has not chosen': 'Standardstil für alle, die keinen gewählt haben',
  'Everyone can choose their own style in Settings. Every style is painted with each scene, so changing this paints nothing.':
    'In den Einstellungen kann sich jede Person ihren eigenen Stil aussuchen. Jede Szene wird in jedem Stil gemalt; eine Änderung hier malt also nichts.',
  '{n} recipe without a scene': '{n} Rezept ohne Szene',
  '{n} recipes without a scene': '{n} Rezepte ohne Szene',
  'Batch mode': 'Batch-Modus',
  'Ordered': 'Bestellt',
  'Arrived, last 7 days': 'Angekommen, letzte 7 Tage',
  'Gemini\'s average time, last 7 days': 'Geminis Ø-Dauer, letzte 7 Tage',
  'The average counts {timed} of {arrived} pictures: older ones have no finish time.':
    'Der Schnitt zählt {timed} von {arrived} Bildern: ältere haben keine Fertigzeit.',
  '{n} scene lacking a style': '{n} Szene, der ein Stil fehlt',
  '{n} scenes lacking a style': '{n} Szenen, denen ein Stil fehlt',
  'Paint scenes in every style (batch)': 'Szenen in jedem Stil malen (Batch)',
  'Collect finished pictures': 'Fertige Bilder abholen',
  'Shrink stored pictures': 'Gespeicherte Bilder verkleinern',
  'Shrinking… {n} checked': 'Verkleinere … {n} geprüft',
  '{n} picture shrunk, {size} saved.': '{n} Bild verkleinert, {size} gespart.',
  '{n} pictures shrunk, {size} saved.': '{n} Bilder verkleinert, {size} gespart.',
  '{n} file could not be shrunk and was left as it was.': '{n} Datei konnte nicht verkleinert werden und blieb, wie sie war.',
  '{n} files could not be shrunk and were left as they were.': '{n} Dateien konnten nicht verkleinert werden und blieben, wie sie waren.',
  '{n} queued in this run.': '{n} in diesem Durchlauf in Auftrag gegeben.',
  '{done} collected, {failed} failed, {waiting} still waiting.': '{done} abgeholt, {failed} fehlgeschlagen, {waiting} warten noch.',
  '{n} could not be queued; the recipe keeps the picture it shows.': '{n} konnte nicht in Auftrag gegeben werden; das Rezept behält sein Bild.',
  '{n} could not be queued; the recipes keep the pictures they show.': '{n} konnten nicht in Auftrag gegeben werden; die Rezepte behalten ihre Bilder.',
  'Batch mode refused every batch, so the run stopped: {error}': 'Der Batch-Modus hat jeden Batch abgelehnt, deshalb wurde der Lauf angehalten: {error}',
  'Baroque': 'Barock',
  'Impressionism': 'Impressionismus',
  'Post-Impressionism': 'Postimpressionismus',
  'Cubism': 'Kubismus',
  'Pop Art': 'Pop Art',
  'Modern': 'Moderne',
  'Creative': 'Kreativ',
  'Off': 'Aus',
  '{model}, about {cents} ct a picture': '{model}, etwa {cents} ct pro Bild',
  'JSON repair': 'JSON-Reparatur',
  'Only when an answer is not valid JSON: sent once more, to the model that gave it.': 'Nur wenn eine Antwort kein gültiges JSON ist: noch einmal geschickt, an das Modell, das sie gab.',
  'System check (Gemini)': 'Systemprüfung (Gemini)',
  'Run check in Admin → System, once per Gemini model.': 'Prüfung starten unter Admin → System, einmal pro Gemini-Modell.',
  'System check (Claude)': 'Systemprüfung (Claude)',
  'Run check in Admin → System, once per Claude model.': 'Prüfung starten unter Admin → System, einmal pro Claude-Modell.',
};

export default admin;
