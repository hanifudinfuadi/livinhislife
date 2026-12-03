# 🎬 Storyboard Template - VideoEdits

## 📖 Structure & Guidelines

### Scene Structure Format
```
[Scene ID]: [Scene Description]
- Duration: [Time duration]
- Visual Elements: [What will be shown]
- Audio/Text: [Narration + Overlay text]
- Transition Effect: [Fade, Zoom, etc.]
```

### Template Examples

#### Opening Scene Template (0:00 - 0:15)
```markdown
# SCENE_01: Introduction
**Duration**: 15 seconds
**Visuals**: 
- Wide shot of main subject
- Slow zoom in effect (Bricolage Grotesque style)
- Paper texture overlay (warm tones #f6f3f1)

**Audio**:
- Voiceover introduces topic with deep, resonant tone
- Ambient background noise fade-in
- Soft acoustic music starts at 0.5s

**Text Overlay**:
0:00-0:05: "The Story Begins" 
  Font: Bricolage Grotesque (84px)
  Position: Center bottom
  
0:10-0:15: Your Introduction Name/Title
  Font: Inter Tight (40px)
  Position: Bottom right corner
```

#### Transition Scene Template (0:15 - 0:25)
```markdown
# SCENE_02: Narrative Flow
**Duration**: 10 seconds
**Visuals**: 
- Medium shot with subtle camera movement
- Cross-dissolve transition (0.3s ease-in-out)
- Color grade shift toward warm accents

**Audio**:
- Voiceover continues narrative thread
- Music builds to first beat sync point
- Subtle reverb effect applied at 5s mark

**Text Overlay**:
0:16-0:20: "The Journey Continues"  
  Font: Bricolage Grotesque (64px)
  Position: Center screen, fades in/out
```

#### Closing Scene Template (0:30+ - End)
```markdown
# SCENE_FINAL: Call to Action
**Duration**: [Variable duration]
**Visuals**: 
- Static shot of key subject
- Warm accent highlight effect
- Paper texture fade-out transition

**Audio**:
- Voiceover delivers final message
- Music sync with chorus section beat
- Fade-out audio to ambient silence

**Text Overlay**:
[Final CTA Text]  
Font: Inter Tight (52px)
Position: Full screen, centered
```

## 🎯 Custom Storyboard Generation Rules

### Input Requirements from Admin
1. **Subject matter**: What will be featured?
2. **Duration preference**: Target video length?
3. **Style reference**: Any visual aesthetics to match?
4. **Transitions needed**: Specific effects requested?
5. **Music/sound**: Audio preferences for sync?

### AI Creative Decision Guidelines
- Auto-detect subject from raw_footage folder contents
- Maintain Oriel Studio warm neutral aesthetic (#f6f3f1 & #0b0b0c)
- Apply responsive typography scale (70-84px to 19px based on viewport)
- Use fade transitions (0.3s ease-in-out curve) as default
- Sync text timing with visual emphasis points
