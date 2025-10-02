/***********************
 * Sentinel-2 RGB 뷰어
 * - 날짜 범위 + 구름(%) 필터
 ***********************/

// 0) ROI: 필요에 맞게 수정하세요 (여기선 서울 인근 3km 버퍼)
var roi = ee.Geometry.Point([126.98, 37.57]).buffer(3000);
Map.setOptions('HYBRID');
Map.centerObject(roi, 11);
Map.addLayer(roi, {color:'yellow'}, 'ROI');

// 1) UI 패널
var panel = ui.Panel([], ui.Panel.Layout.flow('vertical'), {
  width: '320px', padding: '8px', backgroundColor: 'white', position: 'top-left'
});
panel.add(ui.Label('Sentinel-2 RGB (날짜+구름 필터)', {fontWeight:'bold'}));

panel.add(ui.Label('시작일 (YYYY-MM-DD)'));
var startTb = ui.Textbox({value: '2025-06-01'});

panel.add(ui.Label('종료일 (YYYY-MM-DD)'));
var endTb   = ui.Textbox({value: '2025-06-30'});

panel.add(ui.Label('구름 허용치 (%)'));
var cloudSl = ui.Slider({min:0, max:100, value:20, step:1});
panel.add(cloudSl);

var runBtn = ui.Button('영상 불러오기', function(){
  var start = startTb.getValue();
  var end   = endTb.getValue();
  var cloud = cloudSl.getValue();

  // 2) Sentinel-2 컬렉션 필터
  var col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(roi)
    .filterDate(start, end)
    .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', cloud))
    .sort('CLOUDY_PIXEL_PERCENTAGE');  // 구름 적은 순

  // 3) 결과 개수 확인 후 가장 좋은 1장 시각화
  col.size().evaluate(function(n){
    Map.layers().reset();
    Map.addLayer(roi, {color:'yellow'}, 'ROI');
    if (n === 0) {
      print('⚠️ 조건에 맞는 Sentinel-2 영상이 없습니다. 기간/구름 허용치를 조정하세요.');
      return;
    }
    var img = ee.Image(col.first());
    Map.addLayer(img.select(['B4','B3','B2']), {min:0, max:3000}, 'S2 RGB');
    Map.centerObject(roi, 11);

    // 4) 선택된 영상의 메타데이터 출력
    img.toDictionary([
      'system:index',
      'SENSING_TIME',
      'CLOUDY_PIXEL_PERCENTAGE',
      'SPACECRAFT_NAME'
    ]).evaluate(function(meta){
      print('✅ 선택된 장면', meta['system:index']);
      print('위성/시간', meta['SPACECRAFT_NAME'], meta['SENSING_TIME']);
      print('구름(%)', meta['CLOUDY_PIXEL_PERCENTAGE']);
    });
  });
});

panel.add(startTb);
panel.add(endTb);
panel.add(runBtn);
ui.root.add(panel);

/* 참고:
 * - 표시 범위(min/max)는 시각화 스트레치일 뿐, 원본 픽셀값은 변하지 않습니다.
 * - ROI를 직접 지정하고 싶다면 ee.Geometry.Polygon(...) 등으로 교체하세요.
 */
