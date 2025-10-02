var cloudThreshold =25
if (cloudThreshold > 30) {
  print('구름 조건이 너무 널널합니다');
} else if (cloudThreshold > 10) {
  print('적당한 조건');
} else {
  print('엄격한 조건');
}
// 예시: 서울 시청 좌표
var roi = ee.Geometry.Point([126.97797, 37.56654]);

switch (roi.type()) {      // 'Point' 반환
  case 'Point':   print('포인트'); break;
  case 'Polygon': print('폴리곤'); break;
  default:        print('기타');
}
