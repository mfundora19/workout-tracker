/* =========================================================================
 * Focus — Built-in exercise library
 * -------------------------------------------------------------------------
 * Curated starter exercises for My Workouts. Seeded idempotently on boot:
 * entries missing from the library (matched by normalized name) are added
 * once; user edits are never overwritten. Works fully offline.
 * ========================================================================= */
window.FocusExerciseLibrary = {
  version: 1,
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
    }
  ]
};
