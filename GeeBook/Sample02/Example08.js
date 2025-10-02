/*********************************************************
 * SplitPanel + Select(베이스맵) + 동기화 + RGB 레이어 토글/투명도
 * (ES5 문법)
 *********************************************************/

// 0) 데이터 준비 (ROI, Sentinel-2 한 장)
var roi = ee.Geometry.Point([126.98, 37.57]).buffer(3000);
var col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(roi)
  .filterDate('2025-06-01', '2025-06-30')
  .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', 20))
  .sort('CLOUDY_PIXEL_PERCENTAGE');

// 1) 좌/우 지도 생성 + 초기 설정
var leftMap  = ui.Map();
var rightMap = ui.Map();
leftMap.setCenter(126.98, 37.57, 11);
rightMap.setCenter(126.98, 37.57, 11);
leftMap.setOptions('HYBRID');
rightMap.setOptions('HYBRID');

// 2) 컨트롤 UI (베이스맵 선택, RGB 토글, 투명도)
var baseSelect = ui.Select({
  items: ['ROADMAP','SATELLITE','HYBRID','TERRAIN'],
  value: 'HYBRID',
  onChange: function(v){
    leftMap.setOptions(v);
    rightMap.setOptions(v);
  }
});
var layerToggle = ui.Checkbox({
  label: 'RGB 레이어 보이기',
  value: true,
  onChange: function(shown){
    if (leftRGB && rightRGB) { leftRGB.setShown(shown); rightRGB.setShown(shown); }
  }
});
var opacitySlider = ui.Slider({
  min:0, max:1, value:1.0, step:0.05,
  onChange: function(op){
    if (leftRGB && rightRGB) { leftRGB.setOpacity(op); rightRGB.setOpacity(op); }
  }
});
var controlPanel = ui.Panel(
  [
    ui.Label('베이스맵 선택', {fontWeight:'bold'}), baseSelect,
    ui.Label('RGB 레이어 표시/투명도', {margin:'8px 0 0 0'}),
    layerToggle, opacitySlider
  ],
  ui.Panel.Layout.flow('vertical'),
  {padding:'8px', backgroundColor:'white'}
);

// 3) 왼쪽 패널(컨트롤 + 지도) 구성, SplitPanel 배치
var leftPanel = ui.Panel([controlPanel, leftMap],
  ui.Panel.Layout.flow('vertical'), {width:'100%'});
var split = ui.SplitPanel(leftPanel, rightMap, 'horizontal', true);
ui.root.widgets().reset([split]);

// 4) 지도 동기화(이동/줌) — Linker 사용
var linker = ui.Map.Linker([leftMap, rightMap]);

// 5) RGB 레이어 추가 (데이터가 있을 때만)
var leftRGB, rightRGB;  // 나중에 UI에서 제어할 핸들
col.size().evaluate(function(n){
  if (n === 0) {
    print('조건에 맞는 Sentinel-2 영상이 없습니다. 기간/구름 조건을 조정하세요.');
    return;
  }
  var s2  = ee.Image(col.first());
  var rgb = s2.select(['B4','B3','B2']);                // Sentinel-2 RGB

  leftRGB  = leftMap.addLayer(rgb,  {min:0, max:3000}, 'S2 RGB', true, 1.0);
  rightRGB = rightMap.addLayer(rgb, {min:0, max:3000}, 'S2 RGB', true, 1.0);

  leftMap.addLayer(roi,  {color:'yellow'}, 'ROI');
  rightMap.addLayer(roi, {color:'yellow'}, 'ROI');

  // 선택된 장면 요약 출력(선택사항)
  s2.toDictionary(['system:index','CLOUDY_PIXEL_PERCENTAGE','system:time_start'])
    .evaluate(function(meta){
      var t = meta['system:time_start']
        ? new Date(meta['system:time_start']).toISOString().slice(0,19).replace('T',' ')
        : '(unknown)';
      print('선택된 장면:', meta['system:index'], '| 구름(%):', meta['CLOUDY_PIXEL_PERCENTAGE'], '| 시간(UTC):', t);
    });
});