// [1] 관심지역: 서울시 중심점 기준 버퍼
var roi = ee.Geometry.Point([126.978, 37.566]).buffer(10000);

// [2] Sentinel-2 SR 영상 수집 (2023년 여름, 구름 < 10%)
var bands = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12']; // Blue, Green, Red, NIR, SWIR1, SWIR2

var s2 = ee.ImageCollection("COPERNICUS/S2_SR")
  .filterBounds(roi)
  .filterDate('2023-06-01', '2023-08-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 10))
  .map(function(img) {
    return img.select(bands).copyProperties(img, ['system:time_start']);
  })
  .median()
  .clip(roi);

// [3] 샘플 포인트 정의 (class: 수계=0, 식생=1, 도시=2)
/**
var water = ee.FeatureCollection([
  ee.Feature(ee.Geometry.Point([126.975, 37.565]), {class: 0}),
  ee.Feature(ee.Geometry.Point([126.972, 37.568]), {class: 0})
]);
**/
var water = ee.FeatureCollection([
  ee.Feature(geometry, {class: 0})
]);
/**
var vegetation = ee.FeatureCollection([
  ee.Feature(ee.Geometry.Point([126.985, 37.571]), {class: 1}),
  ee.Feature(ee.Geometry.Point([126.983, 37.569]), {class: 1})
]);
**/
var vegetation = ee.FeatureCollection([
  ee.Feature(forest, {class: 1})
]);
/**
var urban = ee.FeatureCollection([
  ee.Feature(ee.Geometry.Point([126.990, 37.563]), {class: 2}),
  ee.Feature(ee.Geometry.Point([126.993, 37.562]), {class: 2})
]);
**/
var urban = ee.FeatureCollection([
  ee.Feature(build, {class: 2})
]);
var trainingSamples = water.merge(vegetation).merge(urban);

// [4] 밴드값 추출 → 학습 데이터 생성
var training = s2.sampleRegions({
  collection: trainingSamples,
  properties: ['class'],
  scale: 10
});

// [5] Random Forest 분류기 학습
var classifier = ee.Classifier.smileRandomForest(50).train({
  features: training,
  classProperty: 'class',
  inputProperties: bands
});

// [6] 전체 이미지에 분류기 적용
var classified = s2.classify(classifier);

// [7] 결과 시각화
Map.centerObject(roi, 13);
Map.addLayer(classified, {
  min: 0, max: 2,
  palette: ['0000FF', '00FF00', 'FF0000'] // 파랑=수계, 초록=식생, 빨강=도시
}, 'Random Forest 분류');

// [8] 정확도 평가 (혼동행렬)
var confMatrix = classifier.confusionMatrix();
print('Confusion Matrix:', confMatrix);
print('Accuracy:', confMatrix.accuracy());
