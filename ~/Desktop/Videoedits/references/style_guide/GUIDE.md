# 🎨 Style Guide for VideoEdits - Oriel Studio Portfolio

## 📖 Visual Aesthetic Direction

### Primary Color Palette (Based on Oriel Studio)
```css
:root {
  /* Light Mode */
  --or-paper: #fafaf9;        /* Archival paper background */
  --or-ink: #0b0b0c;         /* Primary text color */
  --or-warm: #f6f3f1;        /* Warm accents */
  --or-mute: #8b8a90;        /* Muted secondary text */
  
  /* Dark Mode */
  --dark-paper: #101012;     /* Deep dark background */
  --dark-ink: #f2f0ec;       /* Light text in dark mode */
  --dark-warm: #17161a;      /* Warm dark accents */
}
```

### Typography Scale (Responsive)
```css
/* Font Families */
font-family-display: 'Bricolage Grotesque', sans-serif;  /* Hero & Headings */
font-family-body: 'Inter Tight', sans-serif;            /* Body text */

/* Responsive Scale */
--r: min(calc(100cqw / 90), calc(100cqh / 56.25));

/* Typography Sizes */
- Hero Title:    70-84px (Bricolage Grotesque)
- Section Head:  52-64px (Bricolage Grotesque)
- Card Title:    40-52px (Inter Tight)
- Body Text:     19px (Inter Tight)
```

### Transition Effects
```javascript
// Crossfade transitions
const FADE_DURATION = 300; // milliseconds
const EASE_CURVE = 'ease-in-out';

// Zoom transitions for emphasis shifts
const ZOOM_FACTOR = 1.2;
const SMOOTH_EASING = (t) => {
  return Math.pow(1 - t, 2); // Smooth easing curve
};
```

## 🎬 Style Application Guidelines

### Scene-by-Scene Styling Rules
1. **Opening Scene**: Use deep blacks (#0b0b0c) with paper warmth tones
2. **Narrative Transitions**: Cross-fade (0.3s) with Bricolage Grotesque typography scaling
3. **Call-to-Action Sections**: Highlight warm tones (#f6f3f1) for emphasis
4. **Footer/Closing**: Dark mode aesthetic with muted grays

### Text Overlay Standards
- **Font Priority**: Bricolage Grotesque > Inter Tight (fallback)
- **Line Height**: 1.2em for readability
- **Max Width**: 80% of viewport width
- **Text Contrast**: Maintain WCAG AA compliance minimums

### Color Grading Consistency
```css
/* Warm Neutral Tones */
color: var(--or-warm);
background: var(--or-paper);

/* Deep Black Aesthetics */
color: var(--or-ink);
background: var(--dark-paper);

/* Accent Colors for Emphasis */
accent-color: #f6f3f1; /* Light mode */
accent-color: #17161a; /* Dark mode */
```

## 🎨 Collaborative Editing Feedback Loop

### Review Criteria Checklist
- [ ] Color palette consistency across all scenes
- [ ] Typography hierarchy maintained properly
- [ ] Transition smoothness (0.3s ease-in-out standard)
- [ ] Text placement & timing appropriateness
- [ ] Visual contrast accessibility compliance
