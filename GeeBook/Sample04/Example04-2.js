// ----------------------
// 1) 남한 영역
// ----------------------
var gaul0 = ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level0');
var south = gaul0.filter(ee.Filter.eq('ADM0_NAME', 'Republic of Korea'));
var region = south.geometry();

// ----------------------
// 2) MODIS LST (°C 변환 + QC마스크)
// ----------------------
var lstDaily = ee.ImageCollection('MODIS/061/MOD11A1')
  .filterBounds(region)
  .filterDate('2025-06-01', '2025-08-31')
  .map(function(img){
    var qc = img.select('QC_Day');
    var good = qc.bitwiseAnd(3).eq(0);
    var lstC = img.select('LST_Day_1km')
                  .multiply(0.02).subtract(273.15)
                  .updateMask(good);
    return lstC.copyProperties(img, ['system:time_start']);
  });

// ----------------------
// 3) 여름 평균 지도
// ----------------------
var summerMean = lstDaily.mean().clip(region);
Map.centerObject(region, 7);

var visParams = {
  min: 20, max: 40,
  palette: ['yellow', 'orange', 'red']
};
Map.addLayer(summerMean, visParams, '2025 여름 평균 LST (남한)');

// ----------------------
// 4) 범례 (Legend) 추가
// ----------------------
function addLegend() {
  var legend = ui.Panel({style: {position: 'bottom-left'}});
  var title = ui.Label({
    value: '온도 범례 (°C)',
    style: {fontWeight: 'bold', fontSize: '14px', margin: '0 0 4px 0'}
  });
  legend.add(title);

  // 범례 항목: 색 + 라벨
  var makeRow = function(color, name) {
    var colorBox = ui.Label('', {
      backgroundColor: color,
      padding: '8px',
      margin: '0'
    });
    var description = ui.Label(name, {margin: '0 0 4px 6px'});
    return ui.Panel([colorBox, description], ui.Panel.Layout.Flow('horizontal'));
  };

  legend.add(makeRow('yellow', '더움 (20–28 °C)'));
  legend.add(makeRow('orange', '매우 더움 (28–33 °C)'));
  legend.add(makeRow('red', '극도로 더움 (33–40 °C)'));

  Map.add(legend);
}
addLegend();

// ----------------------
// 5) 월별 평균 변화 차트
// ----------------------
var months = ee.List.sequence(6, 8);
var monthlyIC = ee.ImageCollection(
  months.map(function(m){
    m = ee.Number(m);
    var monthlyMean = lstDaily.filter(ee.Filter.calendarRange(m, m, 'month')).mean().clip(region);
    var ts = ee.Date.fromYMD(2025, m, 15).millis();
    return monthlyMean.set('system:time_start', ts).set('month', m);
  })
);

var chart = ui.Chart.image.series({
  imageCollection: monthlyIC,
  region: region,
  reducer: ee.Reducer.mean(),
  scale: 1000,
  xProperty: 'system:time_start'
})
.setChartType('LineChart')
.setOptions({
  title: '2025년 6~8월 남한 월별 평균 지표면 온도',
  hAxis: { title: '월', format: 'M' },
  vAxis: { title: '온도 (°C)' },
  pointSize: 6,
  lineWidth: 2,
});

print(chart);
