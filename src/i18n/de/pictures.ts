/** German: see index.ts for which part of the app this file covers. */
const pictures: Record<string, string> = {
  // ── Styles and their variants (src/lib/pictureStyles.ts) ───────────────────
  'Baroque': 'Barock',
  'Impressionism': 'Impressionismus',
  'Post-Impressionism': 'Postimpressionismus',
  'Cubism': 'Kubismus',
  'Pop Art': 'Pop Art',
  'Modern': 'Moderne',
  'Creative': 'Kreativ',
  'Marker': 'Marker',
  // The art lexicon in Settings (styleEntry)
  'around 1600–1750': 'um 1600–1750',
  'Dark, calm still lifes in oil, like the Dutch breakfast pieces of the 17th century: muted tones, deep shadows, gleaming silver, pewter and glass. The pictures here follow Willem Claesz. Heda.':
    'Dunkle, ruhige Stillleben in Öl wie die holländischen Frühstücksbilder des 17. Jahrhunderts: gedämpfte Töne, tiefe Schatten, glänzendes Silber, Zinn und Glas. Vorbild für die Bilder hier ist Willem Claesz. Heda.',
  'Best-known painters: Rembrandt, Peter Paul Rubens, Johannes Vermeer, Caravaggio': 'Bekannte Maler: Rembrandt, Peter Paul Rubens, Johannes Vermeer, Caravaggio',
  'around 1860–1890': 'um 1860–1890',
  'Quick, loose brushstrokes, bright light and fresh colours; things are suggested rather than drawn in detail. The pictures here follow the late still lifes of Édouard Manet.':
    'Schnelle, lockere Pinselstriche, helles Licht und frische Farben; die Dinge werden angedeutet statt genau gezeichnet. Vorbild für die Bilder hier sind die späten Stillleben von Édouard Manet.',
  'Best-known painters: Claude Monet, Pierre-Auguste Renoir, Edgar Degas, Édouard Manet': 'Bekannte Maler: Claude Monet, Pierre-Auguste Renoir, Edgar Degas, Édouard Manet',
  'around 1880–1905': 'um 1880–1905',
  'Short, slanting brushstrokes in small patches of colour, warm earth tones and solid, almost geometric shapes, as if seen from two sides at once. The pictures here follow the still lifes of Paul Cézanne.':
    'Kurze, schräge Pinselstriche in kleinen Farbflächen, warme Erdtöne und feste, fast geometrische Formen, wie von zwei Seiten zugleich gesehen. Vorbild für die Bilder hier sind die Stillleben von Paul Cézanne.',
  'Best-known painters: Paul Cézanne, Vincent van Gogh, Paul Gauguin, Georges Seurat': 'Bekannte Maler: Paul Cézanne, Vincent van Gogh, Paul Gauguin, Georges Seurat',
  'around 1907–1925': 'um 1907–1925',
  'The dish broken into flat, interlocking planes and shown from several sides at once, in calm blues, browns and ochres. The pictures here follow the still lifes of Juan Gris.':
    'Das Gericht wird in flache, ineinandergreifende Flächen zerlegt und von mehreren Seiten zugleich gezeigt, in ruhigem Blau, Braun und Ocker. Vorbild für die Bilder hier sind die Stillleben von Juan Gris.',
  'Best-known painters: Pablo Picasso, Georges Braque, Juan Gris, Fernand Léger': 'Bekannte Maler: Pablo Picasso, Georges Braque, Juan Gris, Fernand Léger',
  'around 1955–1970': 'um 1955–1970',
  'Everyday things made big and bold. Each scene gets one of three kinds: cake in paint as thick as frosting, a screen print in bright flat colours, or a giant soft sculpture in a gallery.':
    'Alltägliches wird groß und knallig. Jede Szene bekommt eine von drei Spielarten: Kuchen in Farbe so dick wie Zuckerguss, ein Siebdruck in leuchtenden Flächen oder eine riesige Stoffskulptur in einer Galerie.',
  'Best-known artists: Andy Warhol, Roy Lichtenstein, Wayne Thiebaud, Claes Oldenburg': 'Bekannte Künstler: Andy Warhol, Roy Lichtenstein, Wayne Thiebaud, Claes Oldenburg',
  '20th century to today': '20. Jahrhundert bis heute',
  'Two kinds: reduced to a few bold shapes and fields of colour, as in geometric abstraction, or a flat, playful illustration as in a food magazine today.':
    'Zwei Spielarten: auf wenige kräftige Formen und Farbflächen reduziert wie in der geometrischen Abstraktion, oder eine flächige, verspielte Illustration wie in einem heutigen Food-Magazin.',
  'Best-known painters: Piet Mondrian, Josef Albers, Ellsworth Kelly': 'Bekannte Maler: Piet Mondrian, Josef Albers, Ellsworth Kelly',
  'different every time': 'jedes Mal anders',
  'For every picture the AI comes up with an idea of its own, the style included. Anything can happen, surprises too.':
    'Für jedes Bild denkt sich die KI eine eigene Idee aus, auch den Stil. Alles ist möglich, auch Überraschungen.',
  'Frosting': 'Zuckerguss',
  'Screen print': 'Siebdruck',
  'Sculpture': 'Skulptur',
  'Abstract': 'Abstrakt',
  'Illustration': 'Illustration',

  // ── The collage in the gallery, the label on the recipe's picture ──────────
  'Paintings': 'Gemälde',
  '{style} · for this recipe only': '{style} · nur für dieses Rezept',
  'Applies to all recipes except those you chose a style for yourself.': 'Gilt für alle Rezepte, außer denen, für die du selbst einen Stil gewählt hast.',

  // ── The overview ───────────────────────────────────────────────────────────
  '{title} in every style': '{title} in jedem Stil',
  'Styles': 'Stile',
  'Being painted…': 'Wird gemalt…',
  'Not painted yet': 'Noch nicht gemalt',
  '{n} picture': '{n} Bild',
  '{n} pictures': '{n} Bilder',
  'Scene: {title}': 'Szene: {title}',
  'Use for this recipe': 'Für dieses Rezept nehmen',
  'Back to my style': 'Zurück zu meinem Stil',
  'Differs from your style ({style})': 'Weicht von deinem Stil ab ({style})',
  'New scene': 'Neue Szene',
  'Repaint only this picture': 'Nur dieses Bild neu malen',
  'Repaint as:': 'Neu malen als:',
  'Paint in this style': 'In diesem Stil malen',
  'Paint as:': 'Malen als:',
  'Show the painting instead of the photo': 'Gemälde statt Foto zeigen',
  'Show the photo': 'Foto zeigen',
  '{style} · {n} picture in this scene': '{style} · {n} Bild in dieser Szene',
  '{style} · {n} pictures in this scene': '{style} · {n} Bilder in dieser Szene',
  'Picture {n}': 'Bild {n}',
  'Show this one': 'Dieses zeigen',
  'Delete this picture': 'Dieses Bild löschen',
  'Delete this picture for everyone?': 'Dieses Bild für alle löschen?',
  'Other scenes': 'Andere Szenen',
  'by {name}': 'von {name}',
  'Delete scene': 'Szene löschen',
  'Delete this scene for everyone?': 'Diese Szene für alle löschen?',
  'Could not save your choice.': 'Deine Wahl konnte nicht gespeichert werden.',
};

export default pictures;
