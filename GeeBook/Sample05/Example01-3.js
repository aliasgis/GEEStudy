// [1] 동일한 ROI 및 영상
// [1] 서울시 행정구역 불러오기 (South Korea Level 1에서 'Seoul' 필터)
var seoul = ee.FeatureCollection("FAO/GAUL/2015/level1")
               .filter(ee.Filter.eq('ADM1_NAME', 'Seoul'));
Map.centerObject(seoul, 13);

var image = ee.ImageCollection('COPERNICUS/S2_SR')
  .filterBounds(seoul)
  .filterDate('2025-06-01', '2025-08-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 10))
  .median()
  .clip(seoul);

// [2] 밴드 선택
var bands = ['B2', 'B3', 'B4', 'B8'];
var input = image.select(bands);

// [3] 샘플링
var training = input.sample({
  region: seoul,
  scale: 10,
  numPixels: 5000
});

// [4] KMeans 클러스터링 (5개 클래스)
var clusterer = ee.Clusterer.wekaKMeans(5).train(training);

// [5] 분류 적용
var result = input.cluster(clusterer);
Map.addLayer(result.randomVisualizer(), {}, 'Unsupervised Classification');
