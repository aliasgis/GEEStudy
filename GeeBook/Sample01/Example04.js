function add(a, b) {      // a, b : 매개변수(입력)
  return a + b;           // 결과 반환
}

var sum = add(3, 4);      // 3, 4 : 인수(실제 전달 값)
console.log(sum);         // 7
//callback 함수 
function repeat(n, action) {
  for (var i = 0; i < n; i++) action(i);
}

// 함수 싫행
repeat(3, function(i) {
  print('Index', i);
});