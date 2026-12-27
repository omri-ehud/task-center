// A made-up student's calendar, written the way Google Calendar exports one.
const Z = ";TZID=Asia/Jerusalem:";
const event = (...lines) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
const calendar = (...events) => ["BEGIN:VCALENDAR", "PRODID:-//Google Inc//Google Calendar 70.9054//EN", "VERSION:2.0", ...events, "END:VCALENDAR", ""].join("\r\n");
const weekly = (uid, title, from, to, rule, ...more) => event("DTSTART" + Z + from, "DTEND" + Z + to, "RRULE:FREQ=WEEKLY;" + rule, "UID:" + uid + "@google.example", ...more, "SUMMARY:" + title);
// Two lectures a week until mid January, with one called off by deleting it, one cancelled and one moved to the next day.
const biology = (moved = "20261228T140000", ...off) => [
  weekly("bio", "Cell Biology lecture", "20261018T100000", "20261018T120000", "UNTIL=20270115T215959Z;BYDAY=SU,WE", "EXDATE" + Z + "20261206T100000", ...off.map((d) => "EXDATE" + Z + d), "LOCATION:Hall 3", "DESCRIPTION:Bring a laptop", "ATTENDEE;CN=Someone;PARTSTAT=ACCEPTED:mailto:someone@example.test"),
  event("DTSTART" + Z + moved, "DTEND" + Z + moved.replace("T14", "T16"), "UID:bio@google.example", "RECURRENCE-ID" + Z + "20261227T100000", "LOCATION:Hall 5", "SUMMARY:Cell Biology lecture"),
  event("DTSTART" + Z + "20261230T100000", "DTEND" + Z + "20261230T120000", "UID:bio@google.example", "RECURRENCE-ID" + Z + "20261230T100000", "STATUS:CANCELLED", "SUMMARY:Cell Biology lecture"),
];
const others = [
  weekly("bio-r", "Cell Biology (תרגול)", "20261019T120000", "20261019T130000", "COUNT=13;BYDAY=MO"),
  weekly("stat", "הרצאה - Statistics", "20261020T140000", "20261020T160000", "BYDAY=TU"), // no end
  weekly("stat-r", "Statistics recitation", "20261022T090000", "20261022T100000", "INTERVAL=2;BYDAY=TH"),
  event("DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270106", "UID:rent@google.example", "SUMMARY:Pay rent"),
  event("DTSTART" + Z + "20270107T180000", "DTEND" + Z + "20270107T190000", "UID:dentist@google.example", "SUMMARY:Dentist"),
  event("DTSTART;VALUE=DATE:20260301", "RRULE:FREQ=YEARLY", "UID:bday@google.example", "SUMMARY:Dana's birthday"),
];
module.exports = { event, calendar, weekly, biology, others, studies: () => calendar(...biology(), ...others), Z };
