// =======================================
// 0) 대상 지역: 서울특별시 (GAUL level1)
// =======================================
var gaul1 = ee.FeatureCollection('FAO/GAUL/2015/level1')
  .filter(ee.Filter.eq('ADM0_NAME', 'Republic of Korea'));

var seoul = gaul1.filter(ee.Filter.eq('ADM1_NAME', 'Seoul'));
var ROI = seoul.geometry();

Map.centerObject(ROI, 10);
Map.addLayer(seoul.style({color:'black', fillColor:'00000000', width:1}), {}, 'Seoul Boundary');

// =======================================
// 1) Sentinel-2 전처리 & NDBI
//    - QA60 대신 MSK_CLDPRB(구름확률) + SCL 기반 마스킹
// =======================================
function maskS2(image) {
  // 구름확률 40% 미만
  var cld = image.select('MSK_CLDPRB').lt(40);

  // SCL에서 구름/서리/눈 제거
  var scl = image.select('SCL');
  var sclMask = scl.neq(6).and(scl.neq(7)).and(scl.neq(8)).and(scl.neq(11));

  return image.updateMask(cld).updateMask(sclMask).divide(10000);
}

function addNDBI(image) {
  var swir = image.select('B11');
  var nir  = image.select('B8');
  var ndbi = swir.subtract(nir).divide(swir.add(nir)).rename('NDBI');
  return image.addBands(ndbi);
}

function getYearComposite(year) {
  year = ee.Number(year);
  var start = ee.Date.fromYMD(year, 1, 1);
  var end   = ee.Date.fromYMD(year, 12, 31);

  var col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(ROI)
    .filterDate(start, end)
    .map(maskS2)
    .map(addNDBI);

  return col.median().clip(ROI);
}

// =======================================
// 2) UI: 시작년도 / 종료년도 / 지도표시년도
// =======================================
var YEARS = ee.List.sequence(2018, 2025);

var startSelect = ui.Select({
  items: YEARS.getInfo().map(function(y){ return y.toString(); }),
  value: '2018',
  onChange: onRangeChange
});

var endSelect = ui.Select({
  items: YEARS.getInfo().map(function(y){ return y.toString(); }),
  value: '2025',
  onChange: onRangeChange
});

// 지도에 표시할 연도(범위 안에서만 선택 가능)
var mapYearSelect = ui.Select({
  items: [], placeholder: '지도 표시 연도 선택',
  onChange: updateMapForChosenYear
});

print(ui.Label('시작년도:'), startSelect,
      ui.Label('종료년도:'), endSelect,
      ui.Label('지도 표시년도:'), mapYearSelect);

// =======================================
// 3) 연도범위 변경 시: 시계열 계산 + 차트 표시 + 지도연도 목록 갱신
// =======================================
function onRangeChange() {
  var yStart = ee.Number.parse(startSelect.getValue());
  var yEnd   = ee.Number.parse(endSelect.getValue());

  // 시작 > 종료인 경우 자동 정정
  if (yStart.gt(yEnd).getInfo()) {
    // 종료년도를 시작년도와 동일하게 맞춤
    endSelect.setValue(startSelect.getValue(), false);
  }

  // 최종 값 다시 읽기
  var startY = ee.Number.parse(startSelect.getValue());
  var endY   = ee.Number.parse(endSelect.getValue());

  // 1) 시계열 테이블 생성
  var yearsList = ee.List.sequence(startY, endY);
  var fcList = yearsList.map(function(y){
    var comp = getYearComposite(y);
    var mean = comp.select('NDBI').reduceRegion({
      reducer: ee.Reducer.mean(),
      geometry: ROI,
      scale: 20,          // SCL/CLDPRB 해상도 기준
      maxPixels: 1e13
    }).get('NDBI');

    return ee.Feature(null, {
      'year': ee.Number(y),
      'mean': mean
    });
  });

  var ts = ee.FeatureCollection(fcList);

  // 2) 라인 차트: x=year, y=mean
  var chart = ui.Chart.feature.byFeature({
    features: ts,
    xProperty: 'year',
    yProperties: ['mean']
  })
  .setChartType('LineChart')
  .setOptions({
    title: '서울 연도별 NDBI 평균',
    hAxis: {title: '연도'},
    vAxis: {title: '평균 NDBI'},
    lineWidth: 2,
    pointSize: 4,
    legend: {position: 'none'}
  });
  print(chart);

  // 3) 지도 표시 연도 드롭다운 갱신 (범위 내 연도)
  mapYearSelect.items().reset(yearsList.getInfo().map(function(y){ return y.toString(); }));
  mapYearSelect.setValue(endY.format().getInfo(), true); // 기본은 종료연도 표시
}

// =======================================
// 4) 지도 표시연도 변경 시: 해당년도 NDBI 지도 갱신
// =======================================
function updateMapForChosenYear(yearStr) {
  if (!yearStr) return;
  var comp = getYearComposite(ee.Number.parse(yearStr));
  var vis = {min: -0.5, max: 0.5, palette: ['blue','white','red']};

  Map.layers().reset();
  Map.addLayer(comp.select('NDBI'), vis, 'NDBI ' + yearStr);
  Map.addLayer(seoul.style({color:'black', fillColor:'00000000', width:1}), {}, 'Seoul Boundary');
}

// 초기 실행
onRangeChange();