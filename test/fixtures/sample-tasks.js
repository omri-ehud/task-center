// Made-up tasks for the preview. Dates follow today's date.
window.TaskSample=(()=>{
const day=(n,t)=>{const d=new Date();d.setDate(d.getDate()+n);const p=x=>String(x).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`+(t?"T"+t:"")};
const M="https://moodle.example.edu/",at=new Date().toISOString();
const LA="Linear Algebra",WH="World History",PH="Physics";
return {
items:{
 a1:{course:LA,type:"assignment",title:"Problem set 5",due:day(-2,"20:00"),url:M,source:"moodle",prio:1},
 a2:{course:WH,type:"quiz",title:"Reading quiz 8",due:day(0,"23:59"),url:M,source:"moodle"},
 a3:{course:PH,type:"assignment",title:"Lab report 1",due:day(1,"20:00"),url:M,source:"moodle",flag:"In progress"},
 a4:{course:LA,type:"assignment",title:"Problem set 6",due:day(6,"20:00"),mine:{due:day(4)},url:M,source:"moodle",prio:2},
 a5:{course:WH,type:"assignment",title:"תרגיל 3: ניתוח מקור",due:day(9,"23:59"),url:M,source:"moodle"},
 a6:{course:PH,type:"quiz",title:"Unit quiz 4",due:day(12,"23:59"),opens:day(5,"12:00"),url:M,source:"moodle"},
 a7:{course:PH,type:"quiz",title:"Unit quiz 3",due:day(-3,"23:59"),url:M,source:"moodle",moodleDone:true},
 l1:{course:LA,type:"lecture",title:"Lecture 9: Eigenvalues",due:day(-3),url:M,source:"moodle"},
 l2:{course:PH,type:"recitation",title:"Recitation 8",due:day(-1),url:M,source:"moodle"},
 l3:{course:LA,type:"lecture",title:"Lecture 8: Determinants",due:day(-7),url:M,source:"moodle"},
 "exam-la":{course:LA,courseFull:LA,type:"exam",title:"Exam",due:day(35),url:M,source:"moodle",sittings:[{moed:"א",date:day(35,"09:00")},{moed:"ב",date:day(63,"09:00")}],info:{format:"Three hours, five questions",material:"One formula sheet"},
  pastExams:[{id:"pe-1",title:"2026, first sitting",year:2026,url:M,answers:M},{id:"pe-2",title:"2025, second sitting",year:2025,url:M,answers:M},{id:"pe-3",title:"2025, first sitting",year:2025,url:M}]},
 "exam-ph":{course:PH,courseFull:PH,type:"exam",title:"Exam",due:day(42),url:M,source:"moodle",sittings:[{moed:"א",date:day(42,"13:00")}]},
 p1:{type:"prep",tab:"university",examId:"exam-la",course:LA,title:"Write the formula sheet",due:day(11),source:"page"},
 p2:{type:"prep",tab:"university",examId:"exam-la",course:LA,title:"Redo problem sets 1 to 3",source:"page"},
 p3:{type:"prep",tab:"university",examId:"exam-la",course:LA,title:"Summarise lectures 1 to 6",source:"page"},
 m1:{tab:"university",category:"misc",type:"university",title:"Email the lab coordinator",due:day(3),source:"chat"},
 o1:{tab:"other",type:"bill",course:"Home",title:"Pay the electricity bill",due:day(0),prio:2,source:"email"},
 o2:{tab:"other",type:"appointment",course:"Health",title:"Dentist",due:day(8,"10:30"),source:"page"},
 o3:{tab:"other",type:"errand",course:"Errands",title:"להחזיר ספר לספרייה",due:day(2),source:"page"},
 i1:{tab:"idleon",type:"idleon",cat:"daily",course:"World 2",title:"Spend arcade balls",prio:1,source:"chat"},
 i2:{tab:"idleon",type:"idleon",cat:"daily",course:"World 1",title:"Run the boss keys",source:"chat"},
 i3:{tab:"idleon",type:"idleon",cat:"daily",course:"World 3",title:"Collect the salt",source:"chat"},
 i4:{tab:"idleon",type:"idleon",cat:"weekly",repeat:"weekly",course:"World 2",title:"Beat the weekly boss",due:day(3,"15:00"),source:"chat"},
 i5:{tab:"idleon",type:"idleon",cat:"event",course:"Winter event",title:"Trade in the event tokens",due:day(8),source:"chat"}},
ticks:{i3:{done:true,at},l3:{done:true,at},p3:{done:true,at},"pe-2":{done:true,at,score:"88"},"pe-3":{done:true,at,score:"81"}},
meta:{run:{lastRun:day(0),calendar:"primary",idleonReset:"13:28"}},
awaiting:{},skipped:{},past:{},exams:{}};
})();
