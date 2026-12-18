/* =========================================================================
 * Focus — Built-in exercise library
 * -------------------------------------------------------------------------
 * Curated starter package for My Workouts: 71 exercises, 9 workout groups
 * and the default weekly plan "Workouts". Seeded once for a fresh install;
 * if the user deletes it, it never returns on reload or app updates.
 * User edits are never overwritten. Works fully offline.
 * ========================================================================= */
window.FocusExerciseLibrary = {
  version: 5,
  exercises: [
    {
      id: "lib-pull-up",
      name: "Pull Up",
      description: "Upper-body pull for back and biceps, hanging from a bar.",
      muscles: ["Back", "Biceps"],
      difficulty: 4,
      equipment: "Pull-up bar",
      instructions: "Hang with straight arms. Pull the chest to the bar. Lower slowly to full stretch.",
      notes: ""
    },
    {
      id: "lib-push-up",
      name: "Push Up",
      description: "Bodyweight press for chest, shoulders and triceps.",
      muscles: ["Chest", "Shoulders", "Triceps"],
      difficulty: 3,
      equipment: "",
      instructions: "Hands under shoulders, body straight. Lower the chest near the floor. Push back up.",
      notes: ""
    },
    {
      id: "lib-bench-press",
      name: "Bench Press",
      description: "Main chest press, lying on a flat bench.",
      muscles: ["Chest", "Shoulders", "Triceps"],
      difficulty: 3,
      equipment: "Flat bench, barbell or dumbbells",
      instructions: "Lower the weight to mid-chest. Press up without locking hard. Keep feet flat.",
      notes: "Log in notes if done with barbell or dumbbells."
    },
    {
      id: "lib-incline-bench-press",
      name: "Incline Bench Press",
      description: "Chest press on an incline bench, focused on the upper chest.",
      muscles: ["Chest", "Shoulders", "Triceps"],
      difficulty: 3,
      equipment: "Incline bench, barbell or dumbbells",
      instructions: "Set bench to 30-45 degrees. Lower to upper chest. Press up in a straight line.",
      notes: "Log in notes if done with barbell or dumbbells."
    },
    {
      id: "lib-leg-hiit",
      name: "Leg HIIT",
      description: "Short leg interval session alternating hard work and rest.",
      muscles: ["Legs", "Glutes", "Cardio"],
      difficulty: 4,
      equipment: "",
      instructions: "Pick 3-5 leg moves. Work 30-40 seconds, rest 15-20 seconds. Repeat for 10-20 minutes.",
      notes: ""
    },
    {
      id: "lib-treadmill-walk",
      name: "Treadmill Walk",
      description: "Steady indoor walk for cardio and leg endurance.",
      muscles: ["Cardio", "Legs"],
      difficulty: 2,
      equipment: "Treadmill",
      instructions: "Warm up 5 minutes. Walk at a brisk pace 20-40 minutes. Cool down 5 minutes.",
      notes: ""
    },
    {
      id: "lib-stationary-bike",
      name: "Stationary Bike",
      description: "Low-impact cycling for cardio and legs.",
      muscles: ["Cardio", "Legs"],
      difficulty: 2,
      equipment: "Stationary bike",
      instructions: "Set a steady resistance. Pedal 20-45 minutes. Keep the back straight.",
      notes: ""
    },
    {
      id: "lib-outdoor-walk",
      name: "Outdoor Walk",
      description: "Brisk walk outside for easy cardio and leg endurance.",
      muscles: ["Cardio", "Legs"],
      difficulty: 1,
      equipment: "Walking shoes",
      instructions: "Walk at a brisk pace for 20-60 minutes. Swing the arms and keep a tall posture. Cool down with an easy walk.",
      notes: "Low-impact option that also works as active recovery."
    },
    {
      id: "lib-outdoor-cycling",
      name: "Outdoor Cycling",
      description: "Bike ride outside for cardio and leg endurance.",
      muscles: ["Cardio", "Legs", "Glutes"],
      difficulty: 2,
      equipment: "Bicycle, helmet",
      instructions: "Ride at a steady pace for 30-60 minutes. Keep a smooth cadence and drink water on longer rides.",
      notes: "Use a lower gear on climbs to save energy."
    },
    {
      id: "lib-elliptical",
      name: "Elliptical",
      description: "Low-impact machine stride for cardio and legs.",
      muscles: ["Cardio", "Legs", "Glutes"],
      difficulty: 2,
      equipment: "Elliptical machine",
      instructions: "Step on and hold the handles. Move the legs and arms in a smooth stride for 20-40 minutes. Add resistance for a harder session.",
      notes: "Joint-friendly alternative to running."
    },
    {
      id: "lib-rowing-machine",
      name: "Rowing Machine",
      description: "Full-body cardio on a rowing machine for legs, back and arms.",
      muscles: ["Cardio", "Legs", "Back", "Shoulders"],
      difficulty: 3,
      equipment: "Rowing machine",
      instructions: "Push with the legs first, then lean back and pull the handle to the chest. Reverse the order to return: arms, body, legs. Row 15-30 minutes at a steady stroke rate.",
      notes: "Drive with the legs; the arms finish the stroke. Keep the back straight."
    },
    {
      id: "lib-full-body-hiit",
      name: "Full Body HIIT",
      description: "High-intensity interval circuit that works the whole body.",
      muscles: ["Cardio", "Chest", "Legs", "Core"],
      difficulty: 4,
      equipment: "",
      instructions: "Pick 4-6 full-body moves (for example burpees, squats, push-ups and mountain climbers). Work hard for 30-40 seconds, rest 15-20 seconds, and repeat 4-6 rounds.",
      notes: "Scale the moves and rest longer when form starts to break."
    },
    {
      id: "lib-bicep-curl",
      name: "Bicep Curl",
      description: "Classic curl for the front of the upper arm.",
      muscles: ["Biceps"],
      difficulty: 2,
      equipment: "Dumbbells",
      instructions: "Elbows pinned at the sides. Curl up, squeeze. Lower slowly.",
      notes: ""
    },
    {
      id: "lib-hammer-curl",
      name: "Hammer Curl",
      description: "Neutral-grip curl aimed at the brachialis under the biceps.",
      muscles: ["Biceps", "Forearms"],
      difficulty: 2,
      equipment: "Dumbbells",
      instructions: "Palms facing each other. Curl straight forward and up. Lower with control.",
      notes: "This is the forward curl that builds the brachialis."
    },
    {
      id: "lib-chest-fly",
      name: "Chest Fly",
      description: "Wide lying fly that stretches and works the chest.",
      muscles: ["Chest"],
      difficulty: 2,
      equipment: "Flat bench, dumbbells",
      instructions: "Arms slightly bent. Open wide to chest level. Bring back together above the chest.",
      notes: ""
    },
    {
      id: "lib-barbell-curl",
      name: "Barbell Curl",
      description: "Two-arm curl with a barbell for heavier biceps work.",
      muscles: ["Biceps"],
      difficulty: 3,
      equipment: "Barbell",
      instructions: "Grip shoulder width. Curl without swinging. Lower fully.",
      notes: ""
    },
    {
      id: "lib-parallel-dip",
      name: "Parallel Dip",
      description: "Dip on parallel bars for chest and triceps.",
      muscles: ["Chest", "Triceps", "Shoulders"],
      difficulty: 4,
      equipment: "Parallel bars",
      instructions: "Lean slightly forward. Lower until shoulders feel a stretch. Press back up.",
      notes: ""
    },
    {
      id: "lib-tricep-kickback",
      name: "Tricep Kickback",
      description: "Bent-over extension: upper arm back at 90 degrees, straighten until horizontal.",
      muscles: ["Triceps"],
      difficulty: 2,
      equipment: "Dumbbell, bench for support",
      instructions: "Hinge forward, upper arm fixed. Extend the arm back until fully horizontal. Squeeze.",
      notes: ""
    },
    {
      id: "lib-overhead-extension",
      name: "Overhead Extension",
      description: "One or two-arm extension with the arm raised past the head.",
      muscles: ["Triceps"],
      difficulty: 2,
      equipment: "Dumbbell",
      instructions: "Arm up beside the ear. Lower the weight behind the head. Extend straight up.",
      notes: ""
    },
    {
      id: "lib-french-press",
      name: "French Press",
      description: "Lying triceps extension, lowering the weight toward the forehead.",
      muscles: ["Triceps"],
      difficulty: 3,
      equipment: "Flat bench, barbell or dumbbell",
      instructions: "Arms straight above the chest. Bend elbows to lower near the forehead. Extend back up.",
      notes: ""
    },
    {
      id: "lib-hollow-hold",
      name: "Hollow Hold",
      description: "Static hold lying face up with feet lifted off the floor.",
      muscles: ["Abs", "Core"],
      difficulty: 3,
      equipment: "",
      instructions: "Lie face up, lift feet and shoulders slightly. Hold the lower back pressed down. Breathe steady.",
      notes: ""
    },
    {
      id: "lib-knee-tuck",
      name: "Knee Tuck",
      description: "Seated tuck: extend the feet out, then pull the knees in.",
      muscles: ["Abs", "Core"],
      difficulty: 3,
      equipment: "",
      instructions: "Sit on the floor, hands behind. Extend legs forward. Pull knees to the chest. Repeat.",
      notes: ""
    },
    {
      id: "lib-side-bend",
      name: "Side Bend",
      description: "Standing side bend holding a dumbbell, for the obliques.",
      muscles: ["Abs", "Core"],
      difficulty: 2,
      equipment: "Dumbbell",
      instructions: "Stand tall, dumbbell in one hand. Bend sideways down, then return. Switch sides.",
      notes: ""
    },
    {
      id: "lib-russian-twist",
      name: "Russian Twist",
      description: "Seated torso twist for the obliques and full core.",
      muscles: ["Abs", "Core"],
      difficulty: 3,
      equipment: "",
      instructions: "Sit leaning back, feet up or down. Rotate side to side, touching the floor each time.",
      notes: "Hold a plate or dumbbell to make it harder."
    },
    {
      id: "lib-scissor-kick",
      name: "Scissor Kick",
      description: "Alternating up-down leg kicks lying face up.",
      muscles: ["Abs", "Core"],
      difficulty: 3,
      equipment: "",
      instructions: "Lie face up, legs straight. Cross small kicks up and down. Keep the lower back down.",
      notes: ""
    },
    {
      id: "lib-lateral-raise",
      name: "Lateral Raise",
      description: "Side raise for the middle deltoids.",
      muscles: ["Shoulders"],
      difficulty: 2,
      equipment: "Light dumbbells",
      instructions: "Slight bend in elbows. Lift to shoulder height. Lower slowly.",
      notes: ""
    },
    {
      id: "lib-overhead-press",
      name: "Overhead Press",
      description: "Standing press pushing the bar straight up for front shoulders.",
      muscles: ["Shoulders", "Triceps"],
      difficulty: 3,
      equipment: "Barbell",
      instructions: "Bar at chest height. Press straight up over the head. Lower to the chest.",
      notes: ""
    },
    {
      id: "lib-front-raise",
      name: "Front Raise",
      description: "Front raise for the front deltoids.",
      muscles: ["Shoulders"],
      difficulty: 2,
      equipment: "Light dumbbells or plate",
      instructions: "Lift one or both arms forward to shoulder height. Lower with control.",
      notes: ""
    },
    {
      id: "lib-rear-delt-fly",
      name: "Rear Delt Fly",
      description: "Bent-over fly for the rear deltoids and upper back.",
      muscles: ["Shoulders", "Back"],
      difficulty: 2,
      equipment: "Light dumbbells",
      instructions: "Hinge forward. Open arms wide to the sides. Squeeze the shoulder blades.",
      notes: ""
    },
    {
      id: "lib-arnold-press",
      name: "Arnold Press",
      description: "Seated rotating press covering front and side deltoids.",
      muscles: ["Shoulders", "Triceps"],
      difficulty: 3,
      equipment: "Dumbbells, bench",
      instructions: "Start palms facing you at the chin. Rotate out while pressing up. Reverse on the way down.",
      notes: ""
    },
    {
      id: "lib-squat",
      name: "Squat",
      description: "Basic knee-bend move for legs and glutes.",
      muscles: ["Legs", "Glutes"],
      difficulty: 3,
      equipment: "",
      instructions: "Feet shoulder width. Sit back and down. Keep knees over feet. Stand up.",
      notes: "Add a barbell or dumbbells for load."
    },
    {
      id: "lib-romanian-deadlift",
      name: "Romanian Deadlift",
      description: "Hip-hinge move for glutes and hamstrings.",
      muscles: ["Glutes", "Legs", "Back"],
      difficulty: 3,
      equipment: "Barbell or dumbbells",
      instructions: "Soft knees, back flat. Hinge the hips back. Slide the weight down the thighs. Stand tall.",
      notes: ""
    },
    {
      id: "lib-leg-press",
      name: "Leg Press",
      description: "Machine press for quads and glutes.",
      muscles: ["Legs", "Glutes"],
      difficulty: 3,
      equipment: "Leg press machine",
      instructions: "Feet flat on the plate. Lower until knees near 90 degrees. Press without locking.",
      notes: ""
    },
    {
      id: "lib-calf-raise",
      name: "Calf Raise",
      description: "Heel raise for the calves.",
      muscles: ["Calves"],
      difficulty: 1,
      equipment: "",
      instructions: "Stand on one step edge. Rise onto the toes. Lower below the step. Repeat.",
      notes: "Hold a dumbbell for extra load."
    },
    {
      id: "lib-plank-hold",
      name: "Plank Hold",
      description: "Static hold for the full core.",
      muscles: ["Core", "Abs"],
      difficulty: 2,
      equipment: "",
      instructions: "Forearms down, body straight. Squeeze glutes and abs. Hold 20-60 seconds.",
      notes: ""
    },
    {
      id: "lib-alternating-dumbbell-curl",
      name: "Alternating Dumbbell Curl",
      description: "Alternating dumbbell curls with palm rotation (supination).",
      muscles: ["Biceps", "Forearms"],
      difficulty: 2,
      equipment: "Dumbbells",
      instructions: "Stand tall with dumbbells at your sides, palms facing in. Curl one arm up while rotating the palm to face the shoulder. Squeeze, lower slowly, then switch arms.",
      notes: "Also called Supinating Alternating Curl. Keep elbows close to the body."
    },
    {
      id: "lib-drag-curl",
      name: "Drag Curl",
      description: "Curl variation where the elbows move back and the bar stays close to the torso.",
      muscles: ["Biceps"],
      difficulty: 3,
      equipment: "Barbell or EZ bar",
      instructions: "Stand tall with a bar at your thighs. Pull the bar up along the body while driving the elbows back. Squeeze at the top, then lower slowly.",
      notes: "The elbows travel behind the torso instead of staying pinned at the sides."
    },
    {
      id: "lib-concentration-curl",
      name: "Concentration Curl",
      description: "Seated single-arm curl with the elbow braced against the inner thigh.",
      muscles: ["Biceps"],
      difficulty: 2,
      equipment: "Dumbbell, bench",
      instructions: "Sit on a bench with legs wide. Place the back of your upper arm against the inner thigh. Curl the dumbbell toward the shoulder, squeeze, and lower slowly. Switch sides.",
      notes: ""
    },
    {
      id: "lib-incline-dumbbell-curl",
      name: "Incline Dumbbell Curl",
      description: "Dumbbell curl seated on an incline bench with arms hanging straight down in front.",
      muscles: ["Biceps", "Forearms"],
      difficulty: 3,
      equipment: "Incline bench, dumbbells",
      instructions: "Set a bench to 45-60 degrees and sit leaning back. Let the dumbbells hang straight down in front of you with no arm support. Curl up without swinging the shoulders. Lower slowly.",
      notes: "The front-facing counterpart to the spider curl."
    },
    {
      id: "lib-deadlift",
      name: "Deadlift",
      description: "Conventional deadlift: lift the loaded barbell from the floor to standing.",
      muscles: ["Back", "Glutes", "Legs", "Forearms"],
      difficulty: 4,
      equipment: "Barbell",
      instructions: "Stand with feet hip-width, bar over midfoot. Hinge and grip the bar. Brace the core, drive through the floor, and stand tall. Lower the bar along the legs with a flat back.",
      notes: "Keep the back neutral and the bar close to the body. Use a lighter load or blocks to learn the pattern."
    },
    {
      id: "lib-barbell-row",
      name: "Barbell Row",
      description: "Bent-over barbell row for back thickness.",
      muscles: ["Back", "Biceps", "Forearms"],
      difficulty: 3,
      equipment: "Barbell",
      instructions: "Hinge forward with a flat back, knees soft. Grip the bar slightly wider than shoulder width. Pull the bar to the lower ribs, squeeze the back, and lower slowly.",
      notes: "Avoid swinging the torso; keep the neck neutral."
    },
    {
      id: "lib-dumbbell-row",
      name: "Dumbbell Row",
      description: "One-arm row with a dumbbell for the back and biceps.",
      muscles: ["Back", "Biceps", "Forearms"],
      difficulty: 2,
      equipment: "Dumbbell, bench",
      instructions: "Place one knee and hand on a bench, back flat. Let the dumbbell hang. Pull it toward the hip, squeeze the back, and lower slowly. Switch sides.",
      notes: "Also called One-Arm Dumbbell Row. Keep the shoulder from rotating too much."
    },
    {
      id: "lib-single-leg-calf-raise",
      name: "Single-Leg Calf Raise",
      description: "Bodyweight heel raise on one leg at a time for the calves.",
      muscles: ["Calves"],
      difficulty: 2,
      equipment: "",
      instructions: "Stand on one foot, using a wall for balance if needed. Rise onto the toes as high as possible. Hold briefly, then lower slowly. Repeat on the other leg.",
      notes: "Use a step for a deeper stretch or hold a dumbbell for extra load."
    },
    {
      id: "lib-full-leg-training",
      name: "Full Leg Training",
      description: "Complete lower-body session for quads, hamstrings, glutes and calves.",
      muscles: ["Legs", "Glutes", "Calves"],
      difficulty: 4,
      equipment: "Bodyweight or dumbbells",
      instructions: "Do 3 rounds: 12 squats, 10 lunges per leg, 12 glute bridges, and 15 calf raises. Rest 60 seconds between rounds.",
      notes: "Use as a standalone leg day or add load with dumbbells."
    },
    {
      id: "lib-hanging-leg-raise",
      name: "Hanging Leg Raise",
      description: "Hanging crunch variation: raise the legs to the chest while hanging from a bar.",
      muscles: ["Abs", "Core", "Forearms"],
      difficulty: 4,
      equipment: "Pull-up bar",
      instructions: "Hang from the bar with straight arms. Lift the legs to the chest without swinging. Lower slowly with control.",
      notes: "Bend the knees to make it easier; keep the shoulders active."
    },
    {
      id: "lib-hanging-oblique-raise",
      name: "Hanging Oblique Raise",
      description: "Hanging leg raise to the sides for the obliques.",
      muscles: ["Abs", "Core", "Forearms"],
      difficulty: 4,
      equipment: "Pull-up bar",
      instructions: "Hang from the bar with straight arms. Raise both legs together toward one side, then lower slowly. Alternate sides.",
      notes: "Control the swing; bend the knees to reduce difficulty."
    },
    {
      id: "lib-wall-sit",
      name: "Wall Sit",
      description: "Static wall squat that builds leg endurance with bodyweight.",
      muscles: ["Legs", "Glutes"],
      difficulty: 2,
      equipment: "",
      instructions: "Lean your back against a wall and slide down until the thighs are near parallel to the floor. Keep knees over ankles. Hold 30-60 seconds.",
      notes: "Keep the back flat against the wall and breathe steadily."
    },
    {
      id: "lib-face-pull",
      name: "Face Pull",
      description: "Cable or band pull toward the face for the rear delts and upper back.",
      muscles: ["Shoulders", "Back"],
      difficulty: 2,
      equipment: "Cable rope or resistance band",
      instructions: "Set the rope at upper-chest height. Pull it toward your face while opening the hands wide. Squeeze the shoulder blades, then return slowly.",
      notes: "Targets the rear shoulders and upper back. Use light weight and control the pull."
    },
    {
      id: "lib-band-pull-apart",
      name: "Band Pull Apart",
      description: "Standing band pull for the rear shoulders and upper back.",
      muscles: ["Shoulders", "Back"],
      difficulty: 1,
      equipment: "Resistance band",
      instructions: "Hold a band at chest height with straight arms. Pull the hands apart until the band touches the chest. Squeeze the shoulder blades, then return slowly.",
      notes: "Keep the shoulders down and avoid arching the lower back."
    },
    {
      id: "lib-back-extension",
      name: "Back Extension",
      description: "Hyperextension movement for the lower back, glutes and hamstrings.",
      muscles: ["Back", "Glutes", "Legs"],
      difficulty: 2,
      equipment: "Hyperextension bench or floor",
      instructions: "Set the pad below the hips. Hinge down with a flat back. Raise the torso until it is in line with the legs. Squeeze the glutes and lower slowly.",
      notes: "Do not overarch at the top. On the floor, use the Superman hold instead."
    },
    {
      id: "lib-bird-dog",
      name: "Bird Dog",
      description: "Kneeling move for the lower back, core and glutes.",
      muscles: ["Back", "Core", "Glutes"],
      difficulty: 1,
      equipment: "",
      instructions: "Start on hands and knees, back flat. Extend one arm forward and the opposite leg back. Hold briefly, then return and switch sides.",
      notes: "Keep the hips level and stop the lower back from sagging."
    },
    {
      id: "lib-walking-lunge",
      name: "Walking Lunge",
      description: "Forward lunge stepping in a walking pattern for legs and glutes.",
      muscles: ["Legs", "Glutes"],
      difficulty: 3,
      equipment: "",
      instructions: "Step forward into a lunge until both knees are near 90 degrees. Push through the front foot and bring the back leg forward into the next lunge. Keep the torso upright.",
      notes: "Add dumbbells for extra load."
    },
    {
      id: "lib-bulgarian-split-squat",
      name: "Bulgarian Split Squat",
      description: "Rear-foot-elevated split squat for quads, glutes and balance.",
      muscles: ["Legs", "Glutes"],
      difficulty: 3,
      equipment: "Bench or chair",
      instructions: "Place the top of one foot on a bench behind you. Lower the back knee toward the floor. Press through the front foot to stand. Finish the set, then switch legs.",
      notes: "Keep most of the weight on the front leg."
    },
    {
      id: "lib-glute-bridge",
      name: "Glute Bridge",
      description: "Lying hip extension for the glutes and hamstrings.",
      muscles: ["Glutes", "Legs"],
      difficulty: 1,
      equipment: "",
      instructions: "Lie face up with knees bent and feet flat. Drive through the heels and lift the hips until the body is straight from shoulders to knees. Squeeze the glutes, then lower slowly.",
      notes: "Keep the ribs down and avoid overarch in the lower back."
    },
    {
      id: "lib-leg-curl",
      name: "Leg Curl",
      description: "Machine or band curl for the hamstrings.",
      muscles: ["Legs"],
      difficulty: 2,
      equipment: "Leg curl machine or resistance band",
      instructions: "Set the pad above the heels. Curl the heels toward the glutes. Squeeze the hamstrings, then return slowly.",
      notes: "Keep the hips down on the pad."
    },
    {
      id: "lib-leg-extension",
      name: "Leg Extension",
      description: "Machine extension for the quadriceps.",
      muscles: ["Legs"],
      difficulty: 2,
      equipment: "Leg extension machine",
      instructions: "Set the pad on the lower shins. Extend the knees until the legs are straight. Squeeze the quads, then lower slowly.",
      notes: "Use a controlled tempo and avoid kicking the weight."
    },
    {
      id: "lib-lat-pulldown",
      name: "Lat Pulldown",
      description: "Cable pulldown for the lats and biceps.",
      muscles: ["Back", "Biceps"],
      difficulty: 2,
      equipment: "Lat pulldown machine",
      instructions: "Grip the bar wider than shoulder width. Pull the bar to the upper chest while keeping the chest tall. Return slowly with control.",
      notes: "Avoid leaning far back or using momentum."
    },
    {
      id: "lib-triceps-pushdown",
      name: "Triceps Pushdown",
      description: "Cable pushdown for the triceps.",
      muscles: ["Triceps"],
      difficulty: 2,
      equipment: "Cable machine with rope or straight bar",
      instructions: "Pin the elbows at the sides. Push the handle down until the arms are straight. Squeeze the triceps, then return slowly.",
      notes: "Keep the elbows still and the torso upright."
    },
    {
      id: "lib-diamond-push-up",
      name: "Diamond Push Up",
      description: "Close-hand push-up that focuses on the triceps.",
      muscles: ["Triceps", "Chest", "Shoulders"],
      difficulty: 3,
      equipment: "",
      instructions: "Place the hands close together under the chest with thumbs and index fingers forming a diamond. Keep the body straight. Lower the chest toward the hands, then push back up.",
      notes: "Drop to the knees to make it easier."
    },
    {
      id: "lib-kettlebell-swing",
      name: "Kettlebell Swing",
      description: "Explosive hip-hinge swing for power, glutes and cardio.",
      muscles: ["Glutes", "Legs", "Back", "Cardio"],
      difficulty: 3,
      equipment: "Kettlebell",
      instructions: "Hinge at the hips and hike the kettlebell back between the legs. Snap the hips forward to swing it to chest height. Let it fall back into the hinge and repeat.",
      notes: "Power comes from the hips, not the arms. Keep the back flat."
    },
    {
      id: "lib-burpee",
      name: "Burpee",
      description: "Full-body conditioning move combining squat, plank and jump.",
      muscles: ["Cardio", "Legs", "Chest", "Core"],
      difficulty: 3,
      equipment: "",
      instructions: "From standing, squat and place the hands on the floor. Jump the feet back into a plank, then jump them forward. Stand and jump up. Repeat at a steady pace.",
      notes: "Step the feet back instead of jumping for a lower-impact version."
    },
    {
      id: "lib-mountain-climber",
      name: "Mountain Climber",
      description: "Fast alternating knee drives in a plank for core and cardio.",
      muscles: ["Cardio", "Core", "Abs", "Shoulders"],
      difficulty: 2,
      equipment: "",
      instructions: "Start in a high plank with hands under shoulders. Drive one knee toward the chest, then switch legs quickly. Keep the hips low and the core tight.",
      notes: "Slow down if the hips start bouncing."
    },
    {
      id: "lib-prone-leg-raise",
      name: "Prone Leg Raise",
      description: "Lying face down on a bench, raise both legs together to the body line for the lower back and glutes.",
      muscles: ["Back", "Glutes", "Legs"],
      difficulty: 3,
      equipment: "Flat bench",
      instructions: "Lie face down on a bench with hips near the edge and legs straight. Raise both legs together until they reach the line of the body. Squeeze the glutes and lower slowly.",
      notes: "Keep the neck neutral and avoid swinging the legs."
    },
    {
      id: "lib-side-plank-raise",
      name: "Side Plank Raise",
      description: "Side plank with the top leg lifted for the lateral core, glutes and lower back.",
      muscles: ["Back", "Core", "Abs", "Glutes"],
      difficulty: 3,
      equipment: "",
      instructions: "Lie on one side and prop up on the forearm with the elbow under the shoulder. Lift the hips into a straight side plank, raise the top leg, then lower it with control. Switch sides.",
      notes: "Keep the hips stacked and stop the waist from sinking."
    },
    {
      id: "lib-kneeling-diagonal-raise",
      name: "Kneeling Diagonal Raise",
      description: "Kneeling dumbbell raise from the hip diagonally up past the opposite shoulder.",
      muscles: ["Back", "Core", "Shoulders", "Abs"],
      difficulty: 2,
      equipment: "Dumbbell",
      instructions: "Kneel tall holding a dumbbell at one hip. Raise it diagonally across the body to above the opposite shoulder. Lower slowly along the same path and switch sides.",
      notes: "Also called a kneeling woodchop. Keep the torso tall and control the movement."
    },
    {
      id: "lib-ab-wheel-rollout",
      name: "Ab Wheel Rollout",
      description: "Kneeling rollout with an ab wheel for the abs, core and shoulders.",
      muscles: ["Abs", "Core", "Shoulders"],
      difficulty: 4,
      equipment: "Ab wheel",
      instructions: "Kneel with hands on the handles and the wheel under the shoulders. Roll forward while keeping the core tight and back flat. Pull back to the start without letting the hips sag.",
      notes: "Start with a short range and build up; avoid arching the lower back."
    },
    {
      id: "lib-inverted-dumbbell-row",
      name: "Inverted Dumbbell Row",
      description: "Inverted row variation using dumbbells as handles under a bench or on the floor.",
      muscles: ["Back", "Biceps", "Shoulders", "Forearms"],
      difficulty: 3,
      equipment: "Dumbbells, flat bench",
      instructions: "Place two dumbbells under a bench or on the floor at shoulder width. Lie face up and grip the handles with the body straight and heels down. Pull the chest up by bending the elbows, then lower slowly.",
      notes: "Elbows tucked close to the body targets the lats; flared elbows target the upper back and rear shoulders."
    },
    {
      id: "lib-shrug",
      name: "Shrug",
      description: "Shoulder shrug for the upper trapezius.",
      muscles: ["Back", "Shoulders"],
      difficulty: 1,
      equipment: "Barbell or dumbbells",
      instructions: "Stand tall holding weights at your sides with straight arms. Lift the shoulders straight up toward the ears. Squeeze at the top, then lower slowly.",
      notes: "Do not roll the shoulders; keep the neck relaxed."
    },
    {
      id: "lib-prone-y-raise",
      name: "Prone Y Raise",
      description: "Face-down Y raise for the lower trapezius and rear shoulders.",
      muscles: ["Back", "Shoulders"],
      difficulty: 2,
      equipment: "Light dumbbells or bodyweight",
      instructions: "Lie face down with arms overhead forming a Y. Lift the arms off the floor by squeezing the lower shoulder blades. Hold briefly, then lower slowly.",
      notes: "Targets the lower trapezius; use very light weight or no weight."
    },
    {
      id: "lib-v-up",
      name: "V-Up",
      description: "Lying crunch variation that lifts the torso and legs together into a V.",
      muscles: ["Abs", "Core"],
      difficulty: 3,
      equipment: "",
      instructions: "Lie face up with arms extended overhead and legs straight. Lift the torso and legs together to form a V, reaching toward the toes. Lower slowly.",
      notes: "Bend the knees or keep the arms forward to make it easier; keep the lower back from arching."
    },
    {
      id: "lib-side-plank",
      name: "Side Plank",
      description: "Static side hold for the obliques, abs and core.",
      muscles: ["Abs", "Core", "Shoulders"],
      difficulty: 2,
      equipment: "",
      instructions: "Lie on one side with the elbow under the shoulder. Lift the hips until the body forms a straight line. Hold 20-45 seconds, then switch sides.",
      notes: "Keep the hips stacked and breathe steadily; drop to the knee to make it easier."
    },
  ],
  groups: [
    {
      id: "lib-group-cindy-challenge",
      name: "Cindy Challenge",
      description: "Tom Holland's workout (also known as CrossFit Cindy): 5 pull-ups, 10 push-ups and 15 squats is one round. ==Repeat== for ==20 minutes== total and see how many rounds you can do.",
      muscles: ["Mixed"],
      difficulty: 4,
      items: [
        { exerciseName: "Pull Up", sets: null, mode: "reps", reps: 5, durationSec: null, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Push Up", sets: null, mode: "reps", reps: 10, durationSec: null, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Squat", sets: null, mode: "reps", reps: 15, durationSec: null, weight: null, weightUnit: null, notes: "" }
      ]
    },
    {
      id: "mw-mxr1zdkg-b4v0ylh",
      name: "Back - A",
      description: "Back day with pull-ups, deadlifts, barbell rows and shrugs.",
      muscles: ["Back"],
      difficulty: 4,
      items: [
        { exerciseName: "Pull Up", sets: 3, mode: "reps", reps: 8, durationSec: null, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Deadlift", sets: 3, mode: "reps", reps: 8, durationSec: null, weight: 70, weightUnit: "lb", notes: "" },
        { exerciseName: "Barbell Row", sets: 3, mode: "reps", reps: 8, durationSec: null, weight: 70, weightUnit: "lb", notes: "" },
        { exerciseName: "Shrug", sets: 5, mode: "duration", reps: null, durationSec: 15, weight: 33, weightUnit: "lb", notes: "==3/7== method: Start with 3 reps and **increment** each round until 7. 2:30min of resting (2 laps)" }
      ]
    },
    {
      id: "mw-mxr22hke-xbbkuxu",
      name: "Chest - A",
      description: "Chest day with bench press, chest fly and parallel dips.",
      muscles: ["Chest"],
      difficulty: 3,
      items: [
        { exerciseName: "Bench Press", sets: 3, mode: "reps", reps: 12, durationSec: null, weight: 100, weightUnit: "lb", notes: "" },
        { exerciseName: "Chest Fly", sets: 3, mode: "reps", reps: 7, durationSec: null, weight: 30, weightUnit: "lb", notes: "" },
        { exerciseName: "Parallel Dip", sets: 2, mode: "reps", reps: 5, durationSec: null, weight: null, weightUnit: null, notes: "" }
      ]
    },
    {
      id: "mw-mxr27ejk-oogmu75",
      name: "Triceps - A",
      description: "Triceps session with French press, kickbacks and overhead press.",
      muscles: ["Triceps"],
      difficulty: 3,
      items: [
        { exerciseName: "French Press", sets: null, mode: null, reps: null, durationSec: null, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Tricep Kickback", sets: 3, mode: "reps", reps: 10, durationSec: null, weight: 20, weightUnit: "lb", notes: "" },
        { exerciseName: "Overhead Press", sets: 3, mode: "reps", reps: 8, durationSec: null, weight: 19, weightUnit: "lb", notes: "" }
      ]
    },
    {
      id: "mw-mxr2mmxc-i13hjw2",
      name: "Biceps - 3/7 Method",
      description: "Biceps curls using the 3/7 method: start at 3 reps and add one each round up to 7.",
      muscles: ["Biceps"],
      difficulty: 4,
      items: [
        { exerciseName: "Alternating Dumbbell Curl", sets: 4, mode: "duration", reps: null, durationSec: 15, weight: 33, weightUnit: "lb", notes: "3/7 method" },
        { exerciseName: "Hammer Curl", sets: 4, mode: "duration", reps: null, durationSec: 15, weight: 33, weightUnit: "lb", notes: "" },
        { exerciseName: "Concentration Curl", sets: 4, mode: "duration", reps: null, durationSec: 20, weight: 20, weightUnit: "lb", notes: "" }
      ]
    },
    {
      id: "mw-mxr2qjal-um7hto7",
      name: "Abs - A",
      description: "Core session with hollow holds and side bends for the abs and obliques.",
      muscles: ["Abs"],
      difficulty: 2,
      items: [
        { exerciseName: "Hollow Hold", sets: 3, mode: "duration", reps: null, durationSec: 60, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Side Bend", sets: 3, mode: "reps", reps: 12, durationSec: null, weight: 33, weightUnit: "lb", notes: "" }
      ]
    },
    {
      id: "mw-mxr2rv9d-okz7q3f",
      name: "Abs - B",
      description: "Core session with ab wheel rollouts and Russian twists for the abs and obliques.",
      muscles: ["Abs"],
      difficulty: 3,
      items: [
        { exerciseName: "Ab Wheel Rollout", sets: 3, mode: "reps", reps: 8, durationSec: null, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Russian Twist", sets: 3, mode: "reps", reps: 12, durationSec: null, weight: 20, weightUnit: "lb", notes: "" }
      ]
    },
    {
      id: "mw-mxr3hl3d-nspd0a1",
      name: "Abs - C",
      description: "Bodyweight core session with V-ups, hanging leg raises and side planks.",
      muscles: ["Abs"],
      difficulty: 3,
      items: [
        { exerciseName: "V-Up", sets: 3, mode: null, reps: null, durationSec: null, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Hanging Leg Raise", sets: 3, mode: null, reps: null, durationSec: null, weight: null, weightUnit: null, notes: "" },
        { exerciseName: "Side Plank", sets: 3, mode: null, reps: null, durationSec: null, weight: null, weightUnit: null, notes: "" }
      ]
    },
    {
      id: "mw-mxr3k29z-3cqw503",
      name: "Legs - A",
      description: "Leg interval session (HIIT) that alternates hard work and rest.",
      muscles: ["Legs"],
      difficulty: 4,
      items: [
        { exerciseName: "Leg HIIT", sets: null, mode: "duration", reps: null, durationSec: 1800, weight: null, weightUnit: null, notes: "" }
      ]
    }
  ],
  /* Prebuilt weekly plan (Monday -> Sunday) shipped once for new installs. */
  defaultPlan: {
    id: "mw-mxqpx8ak-esnve7r",
    name: "Workouts",
    description: "",
    difficulty: null,
    days: [
      { rest: false, notes: "", items: [
        { kind: "group", groupName: "Back - A" },
        { kind: "group", groupName: "Triceps - A" },
        { kind: "group", groupName: "Abs - A" },
        { kind: "exercise", exerciseName: "Treadmill Walk", config: { sets: null, mode: "duration", durationSec: 1800 } }
      ] },
      { rest: false, notes: "", items: [
        { kind: "group", groupName: "Chest - A" },
        { kind: "group", groupName: "Biceps - 3/7 Method" },
        { kind: "group", groupName: "Abs - B" },
        { kind: "exercise", exerciseName: "Stationary Bike", config: { sets: null, mode: "duration", durationSec: 1800 } }
      ] },
      { rest: false, notes: "", items: [
        { kind: "group", groupName: "Legs - A" },
        { kind: "group", groupName: "Abs - C" },
        { kind: "exercise", exerciseName: "Treadmill Walk", config: { sets: null, mode: "duration", durationSec: 1800 } }
      ] },
      { rest: false, notes: "", items: [
        { kind: "group", groupName: "Back - A" },
        { kind: "group", groupName: "Triceps - A" },
        { kind: "group", groupName: "Abs - A" },
        { kind: "exercise", exerciseName: "Treadmill Walk", config: { sets: null, mode: "duration", durationSec: 1800 } }
      ] },
      { rest: false, notes: "", items: [
        { kind: "group", groupName: "Chest - A" },
        { kind: "group", groupName: "Biceps - 3/7 Method" },
        { kind: "group", groupName: "Abs - B" },
        { kind: "exercise", exerciseName: "Stationary Bike", config: { sets: null, mode: "duration", durationSec: 1800 } }
      ] },
      { rest: false, notes: "", items: [
        { kind: "group", groupName: "Chest - A" },
        { kind: "group", groupName: "Biceps - 3/7 Method" },
        { kind: "group", groupName: "Abs - B" },
        { kind: "exercise", exerciseName: "Stationary Bike", config: { sets: null, mode: "duration", durationSec: 1800 } }
      ] },
      { rest: false, notes: "", items: [
        { kind: "exercise", exerciseName: "Outdoor Walk", config: { sets: null, mode: "duration", durationSec: 5400 } }
      ] }
    ]
  }
};
