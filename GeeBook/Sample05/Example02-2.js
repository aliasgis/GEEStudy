// [1] 관심 지역 설정 (서울 중심 반경 10km)
var roi = ee.Geometry.Point([126.978, 37.566]).buffer(10000);

// [2] ESA WorldCover 2020 불러오기 (클래스별 샘플링 기준)
var landcover = ee.Image("ESA/WorldCover/v100/2020").clip(roi);

// [3] 시각화용 클래스 색상 설정
var palette = [
  '006400', // 10 = 나무
  'FFBB22', // 20 = 관목
  'FFFF4C', // 30 = 초지
  'F096FF', // 40 = 경작지
  'FA0000', // 50 = 도시
  'B4B4B4', // 60 = 벌거벗은 땅
  '0064C8', // 70 = 눈/얼음
  '0096A0', // 80 = 물
  '00CF75', // 90 = 습지
  'FAE6A0'  // 95 = 맹그로브
];

// 관심 클래스와 이름
var classValues = [10, 40, 50, 80]; // 나무, 경작지, 도시, 물
var classNames = ['Forest', 'Cropland', 'Urban', 'Water'];

// [4] 클래스별 샘플 자동 추출
var samples = landcover.stratifiedSample({
  numPoints: 400,
  classBand: 'Map',
  classValues: classValues,
  classPoints: [100, 100, 100, 100],
  region: roi,
  scale: 10,
  geometries: true,
  seed: 42
});

// [5] Sentinel-2 영상 준비
var bands = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];
var s2 = ee.ImageCollection("COPERNICUS/S2_SR")
  .filterBounds(roi)
  .filterDate('2023-06-01', '2023-08-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 10))
  .map(function(img) {
    return img.select(bands).copyProperties(img, ['system:time_start']);
  })
  .median()
  .clip(roi);

// [6] 분류기 학습 (Random Forest)
// Sentinel-2 영상에서 밴드값을 샘플 포인트에 붙이기
var trainingSamples = s2.sampleRegions({
  collection: samples,
  properties: ['Map'],  // 클래스 값 유지
  scale: 10
});

// 분류기 학습
var classifier = ee.Classifier.smileRandomForest(50).train({
  features: trainingSamples,  // ✅ 밴드값 포함된 샘플 사용
  classProperty: 'Map',
  inputProperties: bands
});

// [7] 분류 수행
var classified = s2.classify(classifier);

// [8] 시각화
Map.centerObject(roi, 12);
//Map.addLayer(landcover, {min: 10, max: 95, palette: palette}, 'ESA WorldCover');
Map.addLayer(classified, {
  min: 10,
  max: 95,
  palette: palette
}, 'Random Forest 분류 결과');

// [9] 정확도 평가 (훈련 샘플 기준)
var confusion = classifier.confusionMatrix();
print('훈련용 Confusion Matrix', confusion);
print('훈련 정확도:', confusion.accuracy());

// [10] 샘플 시각화
Map.addLayer(samples, {color: 'yellow'}, '학습 샘플');
