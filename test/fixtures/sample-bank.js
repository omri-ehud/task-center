// A made-up question bank about the weather, for tests and pictures: window.BankSample, or module.exports in Node.
// Nothing in it is from a real exam.
(function () {
  const TOPICS = ["The atmosphere", "Clouds and rain", "Fronts and storms", "Climate zones", "Measuring weather"];
  const SITS = [["2020", "2020, first sitting", 1], ["2023", "2023, first sitting", 2], ["2024", "2024, first sitting", 3], ["2024", "2024, second sitting", 4], ["2025", "2025, first sitting", 5]];
  // topic, text, options, the right one, which sittings (from 0) have it, more
  const ASKED = [
    [0, "Which gas makes up most of the air?", ["Oxygen", "Nitrogen", "Argon", "Carbon dioxide"], 1, [0, 2, 4]],
    [0, "In which layer does most weather happen?", ["Troposphere", "Stratosphere", "Mesosphere", "Thermosphere"], 0, [1, 3]],
    [0, "What happens to air pressure as you climb a mountain?", ["It rises", "It falls", "It stays the same", "It swings daily"], 1, [4]],
    [1, "Which of these clouds forms the highest?", ["Stratus", "Cumulus", "Cirrus", "Nimbostratus"], 2, [0, 1, 4]],
    [1, "Which cloud brings thunder?", ["Cirrus", "Cumulonimbus", "Stratus", "Altocumulus"], 1, [2]],
    [1, "Which of these is not a kind of rain or snow?", ["Hail", "Sleet", "Dew", "Drizzle"], 2, [1, 3], { neg: true }],
    [2, "What does a cold front push up as it moves?", ["Dry air", "Warm air", "Cold air", "Nothing"], 1, [2, 4]],
    [2, "Around a low in the northern half of the world, the wind turns", ["clockwise", "counterclockwise", "straight in", "straight out"], 1, [0, 3]],
    [2, "What gives a tropical storm its energy?", ["Warm sea water", "Cold sea water", "Mountains", "The moon"], 0, [1]],
    [3, "Which zone is the driest?", ["Tropical", "Polar", "Desert", "Temperate"], 2, [3]],
    [3, "What is not one of the main climate zones?", ["Tropical", "Temperate", "Coastal night", "Polar"], 2, [2, 4], { neg: true }],
    [3, "Which map shows a desert climate?", ["Map 1", "Map 2"], 0, [4], { pic: ["map.png"] }],
    [4, "What measures air pressure?", ["Thermometer", "Barometer", "Anemometer", "Rain gauge"], 1, [0, 1, 2, 3]],
    [4, "What measures wind speed?", ["Anemometer", "Barometer", "Hygrometer", "Altimeter"], 0, [3]],
    [4, "A sailor feels dizzy as a storm comes. What on deck shows it first?", ["The barometer", "The compass", "The sail", "The rope"], 0, [4], { clin: true }],
  ];
  const HE = {
    topics: ["האטמוספרה", "עננים וגשם", "חזיתות וסערות", "אזורי אקלים", "מדידת מזג האוויר"],
    asked: { 0: ["איזה גז הוא רוב האוויר?", ["חמצן", "חנקן", "ארגון", "פחמן דו־חמצני"]], 3: ["איזה מהעננים האלה נוצר הכי גבוה?", ["סטרטוס", "קומולוס", "צירוס (Cirrus)", "נימבוסטרטוס"]], 12: ["מה מודד לחץ אוויר?", ["מד חום", "ברומטר", "מד רוח", "מד גשם"]] },
  };
  function make(he) {
    const questions = { info: { bank: { name: he ? "מזג אוויר ואקלים" : "Weather and Climate", format: 1, recent: "2023" } }, sittings: {}, topics: {}, questions: {} }, answers = { answers: {} }, count = {};
    SITS.forEach(([year, name, n]) => { questions.sittings["s" + n] = { name: he ? name.replace(", first sitting", ", מועד א").replace(", second sitting", ", מועד ב") : name, year, n, ...(n === 1 ? { made: "again" } : {}) }; });
    (he ? HE.topics : TOPICS).forEach((name, i) => { questions.topics["t" + (i + 1)] = { name, n: i + 1 }; });
    ASKED.forEach(([topic, t, o, right, sits, more], k) => {
      const [text, options] = (he && HE.asked[k]) || [t, o];
      for (const s of sits) {
        const n = (count[s] = (count[s] || 0) + 1), id = "s" + (s + 1) + "-" + n;
        // The newest sitting has no key, one has a student's guess, and the others official ones.
        const from = s === 4 ? null : s === 1 ? "student" : s === 0 ? "marked" : "official";
        questions.questions[id] = { s: "s" + (s + 1), n, t: text, o: options, topic: "t" + (topic + 1), ...(sits.length > 1 ? { g: "g" + k } : {}), ...(sits.length > 2 && s === 0 ? { w: true } : {}), ...(from ? { has: [from] } : {}), ...more };
        if (from) answers.answers[id] = { given: [{ from, pick: [right] }] };
      }
    });
    return { questions, answers };
  }
  if (typeof window !== "undefined") window.BankSample = { en: make(false), he: make(true) };
  if (typeof module !== "undefined" && module.exports) module.exports = { en: make(false), he: make(true) };
})();
