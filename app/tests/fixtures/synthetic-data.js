/* Synthetic test fixture — clearly fictional data for regression tests only.
 * NOT real user data. Never loaded by the application (index.html does not
 * include this file); only app/tests/smoke-test.html and private QA scripts
 * consume it. Every record uses a `syn-` id and round monthly values. */
(function () {
  "use strict";
  var workouts = [];
  var measurements = [];
  var monthCalories = { "01": 150, "02": 180, "03": 200, "04": 220, "05": 250, "06": 280, "07": 300, "08": 320 };
  var plan = [
    ["2026-01", [5, 8, 12, 19, 26]],
    ["2026-02", [2, 9, 16, 23]],
    ["2026-03", [2, 9, 16, 23, 30]],
    ["2026-04", [6, 8, 13, 14, 15, 20, 22, 27, 29]],
    ["2026-05", [4, 6, 11, 18, 25]],
    ["2026-06", [1, 8, 15, 22, 29]],
    ["2026-07", [6, 8, 13, 20, 27]],
    ["2026-08", [1, 3, 7, 10, 11]]
  ];
  var wn = 0;
  plan.forEach(function (entry) {
    var ym = entry[0];
    var mm = ym.slice(5, 7);
    var kcal = monthCalories[mm];
    entry[1].forEach(function (day) {
      wn++;
      var date = ym + "-" + String(day).padStart(2, "0");
      var stamp = date + "T08:00:00.000Z";
      workouts.push({
        id: "syn-w-" + String(wn).padStart(3, "0"),
        date: date,
        type: "Other",
        duration: null,
        calories: kcal,
        notes: "",
        createdAt: stamp,
        updatedAt: stamp
      });
    });
  });

  var mn = 0;
  function addMeas(date, type, value, unit) {
    mn++;
    var stamp = date + "T07:30:00.000Z";
    measurements.push({
      id: "syn-m-" + String(mn).padStart(3, "0"),
      date: date,
      type: type,
      value: value,
      unit: unit,
      notes: "",
      createdAt: stamp,
      updatedAt: stamp
    });
  }

  var weight = [["2026-01-01", 172], ["2026-02-15", 170], ["2026-04-01", 168], ["2026-05-15", 166],
    ["2026-06-15", 163], ["2026-07-01", 160], ["2026-07-20", 157], ["2026-08-05", 155]];
  var waist = [["2026-01-02", 96], ["2026-02-02", 95], ["2026-03-02", 94], ["2026-04-02", 93],
    ["2026-05-02", 91], ["2026-06-02", 90], ["2026-07-02", 88], ["2026-08-02", 87]];
  weight.forEach(function (r) { addMeas(r[0], "Weight", r[1], "lb"); });
  waist.forEach(function (r) { addMeas(r[0], "Waist", r[1], "cm"); });
  addMeas("2026-01-03", "Neck", 40, "cm");
  addMeas("2026-04-03", "Neck", 39, "cm");
  addMeas("2026-08-03", "Neck", 38, "cm");
  [["2026-01-15", 22], ["2026-03-15", 21], ["2026-05-15", 20], ["2026-07-15", 19], ["2026-08-01", 18.5]]
    .forEach(function (r) { addMeas(r[0], "Body Fat", r[1], "%"); });

  window.FocusTestData = {
    version: 1,
    synthetic: true,
    workouts: workouts,
    measurements: measurements,
    totals: { workouts: 43, measurements: 24, calories: 10200, days: 43, bestMonth: "Apr", bestMonthDays: 9, bestMonthCalories: 1980 }
  };
})();
