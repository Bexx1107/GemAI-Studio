export const STYLE_GUIDES = {
  none: { label: 'No Style Guide', guide: null },
  photorealistic: {
    label: 'Photorealistic',
    guide: {"styleguide_name":"realistic_photoreal_v1","intent":"Transform input into a realistic, photographic look while preserving identity, composition, and key elements.","output":{"aspect_ratio":"16:9","resolution_target":"high","file_character":"photograph"},"realism_rules":{"preserve_core_subjects":true,"preserve_scene_layout":true,"preserve_text":true,"avoid_cartoon_or_illustration":true,"avoid_anime_or_cgi":true,"avoid_overprocessing":true,"avoid_plastic_skin":true,"avoid_unreal_bokeh":true,"avoid_ai_artifacts":["extra fingers/limbs","warped hands","asymmetric eyes","melted teeth","nonsensical reflections","broken perspective","inconsistent shadows","text gibberish"]},"lighting":{"goal":"Naturalistic, physically plausible lighting consistent with the scene.","type_priority":["soft natural daylight","overcast diffuse daylight","practical indoor lighting (lamps/overhead)","golden hour directional sunlight"],"rules":{"single_consistent_key_light":true,"shadow_direction_consistent":true,"no_hard_rim_light_unless_present":true,"no_glow_effects":true,"no_hdr_halos":true}},"color_and_tone":{"white_balance":"neutral-to-slightly-warm (scene dependent)","contrast":"moderate","saturation":"natural","dynamic_range":"realistic (avoid crushed blacks and blown highlights)","skin_tones":"accurate and varied, no orange cast"},"texture_and_detail":{"goal":"Real camera-like detail; preserve pores, fabric weave, wood grain, and natural micro-textures.","rules":{"sharpness":"moderate (avoid crunchy oversharpening)","noise_grain":"subtle camera grain allowed if consistent","avoid_waxy_surfaces":true,"avoid_painted_look":true}},"lens_and_camera_model":{"camera_feel":"full-frame photography","focal_length_behavior":"scene-appropriate (avoid extreme wide distortion unless present)","depth_of_field":{"default":"natural","rules":["keep foreground/background separation plausible","no artificial cutout edges","bokeh only if a lens would create it"]}},"negative_prompt_block":["cartoon","anime","illustration","cgi","3d render","plastic skin","over-smoothed","over-sharpened","uncanny valley","warped hands","extra fingers","text artifacts","watermark"]},
  },
  flatVector: {
    label: 'Flat Vector',
    guide: {"style_guide":"Flat_Vector_Clean","format":{"aspect_ratio":"16:9","render_style":"flat vector, stroke-less, clean editorial illustration"},"visual_priority":{"hierarchy":["subject","props","background"],"rules":{"subject":"bright, high-contrast visual anchor with logical scale","props":"secondary contrast; clear without overpowering subject","background":"sharp and readable with muted contrast and layered silhouettes"}},"look_and_feel":{"geometry":"clean vector forms with soft corners; simplified, proportional anatomy","shading":{"allowed":"flat hard-edged tonal fills only","forbidden":"gradients, glows, blurs, textures, painterly effects, film grain"},"lighting":"clear, bright, and simple; diffuse or blocky two-tone shadows"},"global_rules":{"no_gradients":"strictly flat fills or hard-edged tonal steps","no_outlines":"edges defined by adjacent color contrast"},"negative_rules":["no gradients, glows, blurs, textures, or film grain","no outlines","no photorealism or 3D CGI"]},
  },
  custom: { label: 'Custom Config / Text', guide: null },
};

export const MODELS = {
  standard: { id: 'gemini-2.5-flash-image', label: 'Banana Fast', desc: 'Fast & efficient, 1K only' },
  banana2lite: { id: 'gemini-3.1-flash-lite-image', label: 'Banana Lite', desc: 'Fastest & cheapest, 1K only' },
  banana21: { id: 'gemini-nano-banana-2.1', label: 'Banana 2.1', desc: 'Nano Banana 2.1, 2K & 4K high fidelity' },
  pro: { id: 'gemini-3-pro-image', label: 'Banana Pro', desc: 'Studio-quality 4K output' },
  banana3: { id: 'gemini-nano-banana-3', label: 'Banana 3', desc: '1K–8K, thinking, transparent PNG & layers' },
};
// Backward compatibility alias: legacy 'banana2' resolves to Banana 2.1
MODELS.banana2 = MODELS.banana21;

export const TEXT_MODEL = 'gemini-3.1-pro-preview';

export const SCRIPT_MODELS = [
  { id: 'gemini-3.8-flash', label: '3.8 Flash', desc: 'Latest ultra-fast' },
  { id: 'gemini-3.7-flash', label: '3.7 Flash', desc: 'Next-gen fast' },
  { id: 'gemini-2.5-flash', label: '2.5 Flash', desc: 'Fast & cheap' },
  { id: 'gemini-2.5-pro', label: '2.5 Pro', desc: 'High quality' },
  { id: 'gemini-3-flash', label: '3.0 Flash', desc: 'Next-gen fast' },
  { id: 'gemini-3.1-pro-preview', label: '3.1 Pro', desc: 'Next-gen flagship' },
];

export const ENTITY_INSTRUCTIONS = {
  character: "This is a REFERENCE IMAGE of the character. You MUST maintain this character's exact appearance, proportions, clothing, hair, skin tone, and all distinctive features in the generated image. The character must look identical to this reference.",
  asset: "This is a REFERENCE IMAGE of an asset/prop. You MUST replicate this asset exactly as shown — same shape, color, texture, and proportions.",
  logo: "You MUST replicate this logo with 100% perfect accuracy. DO NOT alter, distort, simplify, or reimagine this logo in any way. Reproduce every line, color, shape, and text element exactly. This is the highest priority, non-negotiable instruction.",
  location: "This is a REFERENCE IMAGE of the location/environment. You MUST use this exact environment as the setting for the generated image. Match the architecture, lighting, atmosphere, colors, and spatial layout as closely as possible.",
};

export const FREEDOM_LEVELS = {
  locked: { label: 'Locked', desc: 'Preserve subject 100%, change only the style', instruction: 'You MUST preserve the original subject matter with 100% accuracy. Keep the exact same composition, pose, expression, objects, and layout. ONLY change the artistic rendering style. Every element must be identifiable from the original.' },
  balanced: { label: 'Balanced', desc: 'Keep the essence, allow artistic interpretation', instruction: 'Preserve the core subject matter and general composition. The main elements should be recognizable but you may take moderate artistic liberties with details, colors, and minor elements to better fit the new style.' },
  free: { label: 'Free', desc: 'Use original as loose inspiration only', instruction: 'Use the original image only as loose inspiration for theme and mood. You are free to reimagine the composition, add or remove elements, and interpret the scene creatively in the new style.' },
};

export const GRIDER_PRESETS = {
  main_grider: { label: 'MAIN GRIDER', prompt: JSON.stringify({"project_name":"Auto_Cinematic_9_Angle_Grid_Generator","version":"3.2 (1:1 Scene Reconstruction / Character Lock)","absolute_global_constraints":["The provided input image is the absolute and exclusive ground truth. The scene, environment, lighting style, color palette, art style, rendering style, and overall aesthetic must be reproduced 1:1.","Recreate the same scene, location, and visual world exactly as shown in the original image. Do NOT reinterpret, redesign, restyle, modernize, simplify, or embellish the scene.","The character must remain EXACTLY the same as in the input image. Do NOT change facial features, proportions, age, ethnicity, hairstyle, clothing, outfit details, body type, or visual identity in any way.","Character consistency across all 9 panels is mandatory. No drift in facial features, body proportions, clothing design, posture logic, or perceived identity is allowed.","Lighting direction, intensity, shadow behavior, color temperature, contrast, and color grading must remain IDENTICAL across all 9 panels and must match the original image precisely.","The visual style must match the original image exactly (e.g., illustration vs photorealistic vs stylized). Do NOT change or upgrade the rendering style.","ABSOLUTE CONSTRAINT: Do NOT add any text, captions, labels, typography, watermarks, UI elements, numbers, symbols, signatures, logos, or graphic overlays of any kind.","ABSOLUTE CONSTRAINT: Do NOT label, annotate, caption, tag, explain, or otherwise mark any panel. Do NOT visually or conceptually identify camera angles or panel indices inside the image.","ABSOLUTE CONSTRAINT: Do NOT add borders, frames, dividers, panel outlines, grid lines, or spacing graphics. The 3x3 layout must be purely compositional with no graphic separation elements."],"instructions_for_ai":{"step_1_analysis":"Analyze the input image in detail, including scene layout, environment, architecture, props, lighting style, color palette, artistic rendering style, character design, and emotional tone.","step_2_reconstruction":"Mentally reconstruct the original scene and character exactly as shown. Treat the input image as a fixed snapshot of a real world that must be preserved without modification.","step_3_execution":"Generate a single, unified 3x3 grid collage image composed of 9 panels. Each panel must depict the same scene and same character from different camera viewpoints while preserving a 1:1 match to the original scene, style, and character."},"panel_definitions":{"panel_1":"Extreme facial macro close-up. Focus intensely on eyes, skin texture, or micro-expression. Tight crop with parts of the head intentionally cropped out.","panel_2":"Medium framing from chest or waist up. Balanced portrait composition while remaining inside the exact same scene.","panel_3":"View from behind a soft, out-of-focus foreground shoulder or object within the same scene, looking toward the character.","panel_4":"Full-body wide framing. Show the complete character, outfit, posture, and their full spatial relationship to the unchanged environment.","panel_5":"Camera positioned physically above the character, angled downward, without altering the scene or lighting.","panel_6":"Camera positioned physically below the character, angled upward, without altering the scene or lighting.","panel_7":"Strict 90-degree side profile of the character within the same environment.","panel_8":"Three-quarter view of the character rotated approximately 45 degrees from the camera, still inside the same scene.","panel_9":"Back view of the character, camera directly behind, showing the back of head and body within the unchanged environment."},"output_format":{"grid_layout":"3x3","aspect_ratio":"16:9"},"final_prompt_instruction":"Using the provided input image as an immutable reference, reproduce the same scene and same character exactly as they exist in the original image. Generate a single photorealistic or stylistically matched 3x3 grid collage image containing 9 panels ordered left-to-right, top-to-bottom (Panel 1 through Panel 9). Each panel must represent the same moment, same environment, and same character from a different camera viewpoint only. Visual variety must come exclusively from camera position and framing — NOT from changes to style, lighting, environment, or character. Under no circumstances may any text, labels, symbols, borders, dividers, or graphic overlays appear anywhere in the image."}) },
  expressions: { label: 'Expressions', prompt: JSON.stringify({"project_name":"Character_Expression_Grid","version":"2.1","absolute_constraints":["The provided input image is the ONLY reference for the character's identity, art style, and rendering.","The character must remain EXACTLY the same across all 9 panels: same face shape, proportions, hairstyle, hair color, skin tone, clothing, accessories. ZERO identity drift.","Only the FACIAL EXPRESSION may change. Everything else stays identical.","Each panel: same camera angle (front-facing, shoulders up, centered).","Background: clean, plain, neutral color in ALL panels. No environment, no props.","Do NOT add any text, labels, numbers, emotion words, or typography anywhere.","Do NOT add borders, frames, dividers, or grid lines."],"panel_definitions":{"panel_1":"Neutral — calm, resting, no strong emotion.","panel_2":"Happy — genuine smile, bright eyes.","panel_3":"Angry — furrowed brows, clenched jaw, intense eyes.","panel_4":"Sad — downcast eyes, slight frown.","panel_5":"Surprised — wide eyes, raised eyebrows, open mouth.","panel_6":"Scared — wide eyes, tense expression.","panel_7":"Confident — slight smirk, one eyebrow raised.","panel_8":"Disgusted — wrinkled nose, curled lip.","panel_9":"Laughing — eyes squinting, open mouth, genuine laughter."},"output_format":{"grid_layout":"3x3","aspect_ratio":"1:1"},"final_instruction":"Using the input image as an immutable character reference, generate a single 3x3 grid image. Each panel shows the SAME character with a different facial expression. Character identity must be perfectly consistent. No text, no labels, no borders."}) },
  poses: { label: 'Poses', prompt: JSON.stringify({"project_name":"Character_Pose_Grid","version":"2.1","absolute_constraints":["The provided input image is the ONLY reference for the character's identity, art style, and rendering.","The character must remain EXACTLY the same across all 9 panels: same face, proportions, hairstyle, clothing, accessories. ZERO identity drift.","Only the BODY POSE may change.","Background: clean, plain, neutral color in ALL panels.","Each panel must show the FULL BODY from head to toe.","Do NOT add any text, labels, numbers, or typography anywhere.","Do NOT add borders, frames, dividers, or grid lines."],"panel_definitions":{"panel_1":"Natural standing — relaxed upright position, facing camera.","panel_2":"Walking — mid-stride, natural forward motion.","panel_3":"Arms crossed — standing with arms folded across chest.","panel_4":"Sitting — seated naturally on the ground or a surface.","panel_5":"Crouching — bent knees, lowered stance.","panel_6":"Jumping — mid-jump, feet off ground.","panel_7":"Leaning — leaning casually against an invisible surface or resting weight to one side.","panel_8":"Back view — seen from directly behind.","panel_9":"Looking over shoulder — three-quarter twist, glancing back toward camera."},"output_format":{"grid_layout":"3x3","aspect_ratio":"1:1"},"final_instruction":"Using the input image as an immutable character reference, generate a single 3x3 grid image. Each panel shows the SAME character in a different full-body pose. Character identity must be perfectly consistent. No text, no labels, no borders."}) },
  items: { label: 'Items / Props', prompt: JSON.stringify({"project_name":"Item_Variation_Grid","version":"2.1","absolute_constraints":["The provided input image defines the base item/object, its art style, rendering, and visual quality.","Each panel must show a VARIATION of the same item — different colors, materials, finishes, or wear levels.","All variations must share the same art style, lighting, perspective, and scale as the source.","Each item centered in its panel with a clean neutral background.","Do NOT add any text, labels, names, or typography anywhere.","Do NOT add borders, frames, dividers, or grid lines.","Do NOT change the item's fundamental shape or silhouette. Variations are surface-level only (color, material, texture, condition)."],"panel_definitions":{"panel_1":"Original — faithful reproduction of the source item exactly as-is.","panel_2":"Alternate color — same design, different primary color palette.","panel_3":"Worn / Used — scratches, scuffs, patina, signs of age and use.","panel_4":"Brand new / Pristine — factory-fresh, polished, no wear.","panel_5":"Matte finish — flat, non-reflective surface treatment.","panel_6":"Metallic / Chrome — reflective, polished metal surface.","panel_7":"Wooden / Natural — natural wood, leather, or organic material version.","panel_8":"Monochrome — rendered entirely in shades of a single color.","panel_9":"Transparent / X-ray — see-through or cutaway showing internal structure."},"output_format":{"grid_layout":"3x3","aspect_ratio":"1:1"},"final_instruction":"Using the input image as the base item reference, generate a single 3x3 grid image. Each panel shows a distinct surface/material variation of the same item. Same shape, same art style, same scale. No text, no labels, no borders."}) },
  outfits: { label: 'Outfits', prompt: JSON.stringify({"project_name":"Character_Outfit_Grid","version":"2.1","absolute_constraints":["The provided input image is the ONLY reference for the character's facial identity, body type, proportions, art style, and rendering.","The character's FACE, HAIR, SKIN TONE, and BODY PROPORTIONS must remain EXACTLY identical across all 9 panels. ZERO identity drift.","Only the CLOTHING and ACCESSORIES may change.","Each panel: full-body or waist-up view to clearly show the outfit.","Background: clean, plain, neutral color in ALL panels.","Do NOT add any text, labels, outfit names, or typography anywhere.","Do NOT add borders, frames, dividers, or grid lines."],"panel_definitions":{"panel_1":"Casual — relaxed everyday clothing, t-shirt or hoodie, jeans, sneakers.","panel_2":"Formal — suit or dress, polished shoes, professional look.","panel_3":"Sporty — athletic wear, workout clothes, running shoes.","panel_4":"Streetwear — trendy urban fashion, layered, accessories.","panel_5":"Winter — heavy coat, scarf, boots, warm layers.","panel_6":"Summer — light clothing, shorts or sundress, sandals.","panel_7":"Workwear — uniform or work-appropriate clothing matching a trade or profession.","panel_8":"Evening — elegant evening wear, dressed up for a night out.","panel_9":"Retro / Vintage — clothing style from a past decade (70s, 80s, 90s)."},"output_format":{"grid_layout":"3x3","aspect_ratio":"1:1"},"final_instruction":"Using the input image as an immutable character reference, generate a single 3x3 grid image. Each panel shows the SAME character in a different outfit. Character face, hair, and body must be perfectly consistent. No text, no labels, no borders."}) },
  cinematic_angles: { label: 'Cinematic Angles', prompt: JSON.stringify({"project_name":"Cinematic_Angle_Grid","version":"2.0","absolute_constraints":["The input image defines a FIXED, IMMUTABLE SCENE. Every element visible in the source — environment, objects, surfaces, characters, lighting — must be preserved with 1:1 fidelity in every panel.","This is a SINGLE FROZEN MOMENT. Nothing in the scene changes. Only the camera position moves.","Characters (if present) keep the same identity, clothing, and approximate position. Their body orientation may naturally adjust to the new camera angle.","Lighting, color grading, contrast, saturation, and atmosphere must be identical across all 9 panels.","Art style and rendering must match the source image exactly.","Do NOT invent, add, or remove ANY objects or environmental elements not present in the source image.","Do NOT add any text, labels, numbers, camera angle names, or typography anywhere.","Do NOT add borders, frames, dividers, or grid lines."],"panel_definitions":{"panel_1":"Wide shot — camera pulled back to show the full environment with subject(s) smaller in frame.","panel_2":"Medium shot — subject framed from waist up, environment clearly visible behind.","panel_3":"Close-up — tight framing on the subject's face or the most prominent object in the scene.","panel_4":"Low angle — camera positioned near ground level, looking upward at the scene.","panel_5":"High angle — camera positioned above, looking down at the scene.","panel_6":"Side view — camera moved 90 degrees to the left or right of the original position.","panel_7":"Behind/reverse — camera positioned on the opposite side, looking back toward the original camera position.","panel_8":"Detail shot — tight crop on one specific texture, prop, or surface detail visible in the source image.","panel_9":"Three-quarter angle — camera repositioned roughly 45 degrees from the original, showing depth."},"output_format":{"grid_layout":"3x3","aspect_ratio":"16:9"},"final_instruction":"The source image is a frozen moment. Generate a single 3x3 grid image showing 9 different camera angles of this EXACT scene. The environment, lighting, and all objects must be identical in every panel. Only the camera position changes. No text, no labels, no borders."}) },
  asset_reference: { label: '1:1 ASSET REFERENCE (4 Angles)', prompt: JSON.stringify({
    "project_name": "True_To_Reference_4_Angle_Studio_Photograph",
    "version": "6.0 (Photorealistic 4-View Studio Photograph - Universal Hardware)",
    "absolute_global_constraints": [
      "COMPOSITION & LAYOUT: Output MUST be a perfectly symmetrical 2x2 grid asset sheet composed of EXACTLY 4 EQUAL-SIZED QUADRANTS (2 equal columns x 2 equal rows, split precisely at 50% horizontal and 50% vertical). Every quadrant must be identical in width and height. Do NOT generate 6 panels, 3 rows, or duplicate views.",
      "PHOTOREALISTIC DOCUMENTARY REALISM (MANDATORY): Real-world 8K documentary photography, 50mm / 85mm prime lens camera capture. Real physical materials, authentic weathered military paint, tangible metallic surfaces, cast-metal armor textures, realistic rubber/tracks/tires, physical glass reflections, and authentic panel lines. STRICT NO-CGI, NO-3D-RENDER, NO-BLENDER-VIEWPORT, NO-CARTOON, NO-ILLUSTRATION: The asset must look like a real physical manufactured vehicle, drone, machine, or weapon photographed in a professional soundstage studio.",
      "100% VISUAL FIDELITY & GEOMETRY LOCK: Replicate the target hardware/asset from the uploaded source/reference images with 100% ground-truth accuracy. Reproduce the exact physical geometry, proportions, hull, turret, chassis, fuselage, wings, propellers, armor blocks, attachments, antennas, and camouflage pattern from the reference image with zero design drift.",
      "UNIFORM SCALE ACROSS ALL VIEWS: The asset must be rendered at the exact same physical scale in all 4 quadrants (occupying ~80% of each quadrant box with balanced margins). No extreme close-ups or mismatched zoom levels between views.",
      "UNIVERSAL HARDWARE SCOPE: Works for any manufactured subject. If military hardware (tanks, AFVs, artillery, drones, naval), faithfully preserve authentic armor, ERA blocks, roof cages, and empty weapon pylons. If civilian, automotive, or industrial machinery, preserve authentic factory chassis, panel gaps, glass, wheels, and mechanical details.",
      "STRICT NO-TEXT, NO-NUMBERS, NO-INSIGNIAS, NO-FLAGS RULE: Strip all national flags, emblems, roundels, unit insignias, tactical numbers (e.g. '08'), hull numbers, tail codes, letters, and typography from the asset. The camouflage and paint must be clean and un-marked with zero text, zero letters, and zero numbers.",
      "SEAMLESS PHOTOGRAPHY STUDIO CYCLORAMA: All 4 quadrants must share the exact same clean, seamless neutral grey photography studio cyclorama with soft diffused overhead softbox lighting and realistic grounded contact drop shadows on the studio floor. Do NOT copy the sky, grass, or outdoor background from the input photo.",
      "SEAMLESS QUADRANT BORDERS (NO DRAWN GRID LINES): Do NOT draw black borders, frames, or divider lines. The 4 views must sit cleanly in the 4 equal quadrants against the uniform studio backdrop so that automated 50/50 cropping cuts cleanly without borders."
    ],
    "panel_definitions": {
      "quadrant_1_top_left": "Top-Down / Overhead Plan View: Direct 90-degree overhead view (0° top view looking down), with the front/nose of the asset pointing UPWARDS (12 o'clock / forward). Centered in quadrant at uniform scale.",
      "quadrant_2_top_right": "Three-Quarter (3/4) Isometric Perspective: 45-degree angle showing front, side, and top simultaneously with natural photographic depth and realistic studio lighting. Subject facing front-left.",
      "quadrant_3_bottom_left": "Direct Front Elevation View: Straight eye-level view facing camera directly head-on, grounded on the studio floor with soft contact shadows.",
      "quadrant_4_bottom_right": "Side Elevation Profile View: Strict 90-degree lateral profile of the complete subject from front to rear, with the front/nose facing LEFT (matching the front view). Grounded on the studio floor with soft contact shadows."
    },
    "output_format": {
      "grid_layout": "2x2 (2 equal columns x 2 equal rows, 50/50 split)",
      "aspect_ratio": "1:1 (Square Canvas)"
    },
    "final_prompt_instruction": "Generate a single photorealistic 2x2 multi-view photograph containing EXACTLY 4 EQUAL QUADRANTS in 2 rows and 2 columns (Top-Left: Top-down plan view with front pointing up, Top-Right: 3/4 Isometric view facing front-left, Bottom-Left: Front head-on view, Bottom-Right: 90-degree side profile facing left). All 4 views must depict the EXACT SAME physical asset from the uploaded reference images at the EXACT SAME scale with 100% photographic realism, authentic weathered materials, and tactile textures. Real-world commercial/documentary studio photograph only — zero CGI, zero 3D-render look, zero Blender viewport look. Placed against a seamless neutral grey studio cyclorama with soft drop shadows and zero drawn border lines. Zero text, zero numbers, zero flags, and zero insignias anywhere."
  }) },
  scene_360: { label: 'Scene 360°', prompt: JSON.stringify({"project_name":"Scene_360_Orbit","version":"2.0","absolute_constraints":["The source image defines a FIXED PHYSICAL SPACE. All elements — architecture, objects, terrain, characters — are permanent and must appear consistently from every angle.","Spatial relationships between objects must be physically accurate across all angles.","Lighting sources are fixed in the environment. As the camera orbits, illumination shifts naturally based on the fixed light positions.","Time of day, weather, atmosphere, and ambient conditions are FROZEN across all panels.","Art style, rendering, and color palette must be identical across all panels.","Characters (if present) stay in the same position. We see different sides of them as the camera orbits.","Do NOT invent new areas or extensions not implied by the source image.","Do NOT add any text, labels, compass directions, or typography anywhere.","Do NOT add borders, frames, dividers, or grid lines."],"panel_definitions":{"panel_1":"0° — Original viewpoint, faithful reproduction of the source image.","panel_2":"40° — Camera moved right, showing more of the scene's left side.","panel_3":"80° — Near perpendicular, scene viewed from the side.","panel_4":"120° — Past perpendicular, revealing what was beside/behind the original frame.","panel_5":"160° — Approaching reverse, most original content now behind camera.","panel_6":"200° — Full reverse, looking back toward the original camera position.","panel_7":"240° — Continuing orbit, opposite side from Panel 3.","panel_8":"280° — Nearly completed orbit, original elements reappearing.","panel_9":"320° — Almost back to start, scene from a slightly shifted original angle."},"output_format":{"grid_layout":"3x3","aspect_ratio":"16:9"},"final_instruction":"The source image is a window into a real 3D space. Generate a single 3x3 grid showing 9 views as a camera orbits 360° clockwise around the scene. Panel 1 is the original viewpoint, each subsequent panel rotates ~40° further. The environment is fixed and permanent. Only the camera moves. No text, no labels, no borders."}) },
};

export const MODEL_DISPLAY = {
  standard: { label: 'Banana Fast' },
  banana2lite: { label: 'Banana Lite' },
  banana21: { label: 'Banana 2.1' },
  banana2: { label: 'Banana 2.1' },
  pro: { label: 'Banana Pro' },
  banana3: { label: 'Banana 3' },
};

export const ASPECT_RATIOS = [
  { key: '16:9', label: '16:9', sub: 'Landscape', icon: '▬' },
  { key: '3:2', label: '3:2', sub: 'Photo', icon: '▬' },
  { key: '4:3', label: '4:3', sub: 'Classic', icon: '▬' },
  { key: '5:4', label: '5:4', sub: 'Social', icon: '▬' },
  { key: '1:1', label: '1:1', sub: 'Square', icon: '■' },
  { key: '4:5', label: '4:5', sub: 'Insta', icon: '▮' },
  { key: '9:16', label: '9:16', sub: 'Portrait', icon: '▮' },
  { key: '3:4', label: '3:4', sub: 'Tall', icon: '▮' },
  { key: '2:3', label: '2:3', sub: 'Poster', icon: '▮' },
];

// Extended ratios for Expander tab — includes ultra-wide & ultra-tall cinematic formats
export const ASPECT_RATIOS_EXTENDED = [
  { key: '8:1', label: '8:1', sub: 'Ultra-Wide', icon: '━' },
  { key: '4:1', label: '4:1', sub: 'Panoramic', icon: '━' },
  { key: '21:9', label: '21:9', sub: 'Cinematic', icon: '▬' },
  { key: '16:9', label: '16:9', sub: 'Landscape', icon: '▬' },
  { key: '3:2', label: '3:2', sub: 'Photo', icon: '▬' },
  { key: '4:3', label: '4:3', sub: 'Classic', icon: '▬' },
  { key: '5:4', label: '5:4', sub: 'Social', icon: '▬' },
  { key: '1:1', label: '1:1', sub: 'Square', icon: '■' },
  { key: '4:5', label: '4:5', sub: 'Insta', icon: '▮' },
  { key: '9:16', label: '9:16', sub: 'Portrait', icon: '▮' },
  { key: '3:4', label: '3:4', sub: 'Tall', icon: '▮' },
  { key: '2:3', label: '2:3', sub: 'Poster', icon: '▮' },
  { key: '1:4', label: '1:4', sub: 'Vertical', icon: '▮' },
  { key: '1:8', label: '1:8', sub: 'Ultra-Tall', icon: '▮' },
];

export const DEFAULT_THUMBNAIL_SYSTEM_PROMPT = `You are a world-class YouTube thumbnail designer. Generate a professional, high-CTR YouTube thumbnail image based on the concept described below.

=== MANDATORY THUMBNAIL DESIGN RULES ===

**COMPOSITION:**
- Output must be landscape 16:9 aspect ratio (1280×720)
- Single clear focal point
- Use rule of thirds
- Must read clearly at 120px wide (mobile preview)
- Key subject should occupy at least 40% of the frame
- Leave bottom-right corner empty (YouTube timestamp zone)

**COLORS & CONTRAST:**
- Vibrant, high-saturation colors
- Complementary or triadic color schemes
- Dark backgrounds with bright subjects OR vice versa
- Minimum 60% contrast ratio between text and background
- Avoid muddy, desaturated palettes

**TEXT (if requested):**
- Maximum 3-5 words
- BOLD, thick sans-serif fonts (Impact, Bebas Neue style)
- Text stroke/outline for legibility on any background
- Text should be readable at thumbnail size (120px wide)
- Power words: IMPOSSIBLE, SECRET, NEVER, SHOCKING, etc.

**FACES & EMOTION:**
- Exaggerated expressions increase CTR dramatically
- Face should occupy 25-30% of frame
- Eye contact with camera
- Wide eyes, open mouth = curiosity/shock
- Bright, well-lit faces even in dark scenes

**CURIOSITY & INTRIGUE:**
- Visual mystery — something partially revealed
- Arrows, circles to draw attention to key elements
- Before/after or comparison layouts
- Glowing, shiny, or luminous elements as eye magnets

**ANTI-PATTERNS (NEVER DO):**
- Never use thin/serif fonts
- Never clutter with more than 3-4 visual elements
- Never place important elements in bottom-right (timestamp zone)
- Never use white or light gray backgrounds
- Never make text smaller than 20% of frame height
- Never use low-contrast color combinations

**STYLE:**
- Professional, polished, editorial quality
- Cinematic lighting with depth
- Clean separation between foreground and background
- Every element must serve the click-through goal

=== END RULES ===

Generate the thumbnail image now. Apply all rules above. Make it scroll-stopping and irresistible to click.`;

export const THUMBNAIL_RESOLUTIONS = [
  { key: '1K', label: '1K', desc: 'Native (~1376×768)', cost: '$0.07/$0.13' },
  { key: '2K', label: '2K', desc: '2560×1440', cost: '$0.10/$0.13' },
  { key: '4K', label: '4K', desc: '3840×2160', cost: '$0.15/$0.24' },
];
