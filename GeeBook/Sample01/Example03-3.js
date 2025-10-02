for ( var i = 0; i < 10; i++) {
  console.log(i);
}

var bands = ['B2', 'B3', 'B4'];       // var만 사용
bands.forEach(function(b) {           // forEach 대신
  print('밴드', b);
});

// while 기본 예제
var i = 0;                 // ① 초기값

while (i < 5) {            // ② 조건 검사 → 참이면 블록 실행
  print('i 값:', i);       // ③ 동작: 현재 값 출력
  i++;                     // ④ 증감: i를 1 증가
}
// 조건(i < 5)이 거짓이 되면 루프 종료

// do … while 기본 예제
var j = 0;

do {
  print('j 값:', j);   // ① 본문 먼저 실행
  j++;                 // ② 증감
} while (j < 5);       // ③ 이후 조건 검사