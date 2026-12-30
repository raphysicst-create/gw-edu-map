# 강원 공간자료 출처와 이용조건 조사

조사일: 2026-09-26 (KST). 공개 산출물의 출처는 강원특별자치도교육청·강원특별자치도·국가기관의 직접 제공 자료로 한정한다. 공공기관이라는 사실만으로 제공기관을 허용하지 않는다. 원본 파일 및 해시는 `data/sources/gangwon/spatial-sources.json`에 기록했다. 아래의 `acquired`는 파일 취득 상태이며 최종 공개 승인 상태가 아니다.

## 행정 경계와 코드

| 자료 | 제공기관·원문 | 기준일·원좌표계 | 취득·이용조건 |
| --- | --- | --- | --- |
| 시도·시군구·행정동 SHP | 국가데이터처, [SGIS 행정구역 통계 및 경계](https://www.data.go.kr/data/15129688/fileData.do), [원본 ZIP](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000003681593&fileDetailSn=1&insertDataPrcus=N) | 2025-06-30, `Korea_2000_Korea_Unified_Coordinate_System` / EPSG:5179, UTF-8 CPG | 포털의 `이용허락범위 제한 없음`. 원본 ZIP SHA-256 `f1cf0f9de453ac7eaacb273f39cee52851183372b9ddfda428a967c3a670b2c6`; 저장·재배포 가능. |
| 현행 법정동 코드 CSV | 국토교통부, [전국 법정동](https://www.data.go.kr/data/15063424/fileData.do), [원본 CSV](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000003687312&fileDetailSn=1&insertDataPrcus=N) | 2026-06-30, 비공간 | 포털의 `이용허락범위 제한 없음`. SHA-256 `e5657d4b53a16f72e42e9c0d91e84ff2d647e70dc56b9408da6fd057d0da45c3`; 저장·재배포 가능. |
| 2023 코드 전환표 | 행정안전부, [강원특별자치도 전환 공지](https://mois.go.kr/frt/bbs/type001/commonSelectBoardArticle.do?bbsId=BBSMSTR_000000000052&nttId=100684), [첨부 XLSX](https://mois.go.kr/cmm/fms/FileDown.do?atchFileId=FILE_001181807m12AjO&fileSn=3) | 2023-06-11 시행, 비공간 | SHA-256 `427bd51b385823b7ab5b6c9bad19da3941a374d47ca08613cc39b26e77cda337`. 게시물의 공공누리 표시를 확인하지 못했다. [행안부 저작권정책](https://mois.go.kr/frt/sub/a08/copyrightPolicy/screen.do)에 따라 원문 재배포는 보류하며, 현행 코드는 위의 2026 국토부 자료로 별도 확인한다. |

SGIS 원본의 강원 시도코드는 `32`, 강원 시군구는 18개, 행정동은 193개다. 이것은 앱 내부 법정동 계열의 시도 `51`과 다른 체계다. 2026-06-30 국토부 CSV에서 강원특별자치도 `5100000000`과 읍면동·리가 빈 18개 시군 행을 확인했다. `data/manual/gangwon/region-crosswalk.json`은 SGIS 시군 5자리와 법정동 시군 10자리, 앱 내부 5자리 코드를 이름까지 대조하여 명시적으로 연결한다. SGIS 행정동 8자리는 그대로 보존한다. 인접 시도는 SGIS `31/33/37`을 내부 `41/43/47`에 대응시킨다.

`scripts/pipeline/gangwon/spatial.ts`는 등록된 ZIP SHA-256을 확인한 후 EPSG:5179 도형을 WGS84 경위도로 변환해 강원 시군구 18개, 인접 시도 3개, 행정동 193개를 반환한다. SGIS 원본의 `BASE_DATE`와 변환된 경위도 범위를 검사한다. 원본 ZIP 및 추출본은 `data/raw/gangwon/research-spatial/`에 보관하며, 앱의 공개 파일 쓰기는 별도 release gate가 담당한다.

## 학교 좌표 조사 결과

2026-09-26 현재 허용된 제공기관이 직접 배포하고, 학교별 공식 식별자와 좌표를 결합할 수 있으며, 영구 저장·재배포까지 확인된 강원 전수 원본은 **확보하지 못했다**. 좌표 없는 공식 학교 주소는 별도 자료이며, 주소를 VWorld 또는 민간 지오코더로 일괄 변환하여 저장하지 않는다.

| 후보 | 확인된 내용 | 현재 판단 |
| --- | --- | --- |
| 국토교통부 국토지리정보원 [국가관심지점정보(POI) 시도별](https://www.data.go.kr/data/15144087/fileData.do) | 제공기관은 국토지리정보원이고 위치좌표·학교 POI를 명시한다. 포털 라이선스는 `공공저작물 : 출처표시 (제 1유형)`이다. [국토지리정보원 배포 페이지](https://map.ngii.go.kr/mi/dwldSvc/poiDwldSvcForm.do)는 시도별 다운로드에 로그인을 요구한다. | 제공기관·이용허락은 적합하나 원본 미취득. 학교 공식 코드 수록 여부·강원 누락률도 미검증. 회원가입 없이 사용 불가. |
| [전국초중등학교위치표준데이터](https://www.data.go.kr/data/15021148/standard.do) | 학교 위치 좌표가 있는 유력 자료이나 포털의 직접 제공기관은 한국교육시설안전원. [학구도 서비스 설명](https://schoolzone.emac.kr/service/intro.do)은 교육부와 시도교육청의 위탁 운영 관계를 명시한다. | 제공기관 허용 목록에 자동 포함되지 않는다. 위탁 관계만으로 원본 출처를 교육부 또는 교육청 직접 제공으로 간주하지 않는다. |
| 행정안전부 도로명주소 위치정보/민원행정기관 전자지도 | 학교 시설 및 주소 좌표 가능성이 있으나 별도 신청·본인확인·용도심사를 요구한다. | 원본 미취득. 학교 공식 코드 연결 여부도 미확인. 신청은 하지 않았다. |
| [나이스 학교기본정보](https://open.neis.go.kr/portal/data/service/selectServicePage.do?infId=OPEN17020190531110010104913&infSeq=2) | 교육부·시도교육청 공식 학교코드와 주소를 제공한다. 공개 설명에는 위도·경도 필드가 없다. | 식별자·주소 기준자료로는 후보이나 좌표 원본으로 취급하지 않는다. |
| 강원특별자치도교육청 [학교시설개방현황](https://www.data.go.kr/data/15117275/fileData.do) | 2026-07-28 기준 학교 643행, 제공기관 및 이용허락은 적합하다. 포털 컬럼 정의는 학교명·지역·시설개방 여부이며 학교코드·주소·위경도는 없다. | 학교 좌표 또는 식별자 결합 원본으로 사용할 수 없다. |

## VWorld 배경지도·건물 자료

[국토교통부 2D 지도 API](https://www.data.go.kr/data/3052419/openapi.do)의 제공기관은 국토교통부, 공공데이터포털 표시 이용허락은 공공누리 1유형이며 인증키가 필요하다. [국토교통부 GIS건물통합정보 WMS/WFS](https://www.data.go.kr/data/15123970/openapi.do)의 포털 표시 이용허락은 제한 없음이나 개발단계 자동승인·운영단계 심의승인이다. 두 서비스 모두 VWorld API를 통해 이용하므로 포털의 데이터 라이선스 표시와 [VWorld 서비스 이용약관](https://www.vworld.kr/v4po_prcint_a001.do)을 함께 검토해야 한다.

조사 시점 VWorld 사이트가 보여 준 약관의 부칙은 2023-08-18 시행이다. 제13조는 인증키를 통한 웹 서비스 연동과 오픈플랫폼 표기를 허용·요구한다. 제19조는 서비스에서 얻은 정보의 복사·제공과 제공 데이터의 저장에 사전 승낙을 요구한다. 따라서 API로 얻은 학교 지오코딩 좌표를 영구 저장하거나, 건물 GeoJSON/지도 타일을 서버·CDN에 지속 캐시하거나 재배포하는 행위의 허용 근거는 확보되지 않았다. 포털의 공공누리·제한 없음 표기만으로 VWorld API 약관의 저장 제한이 해제된다고 판단하지 않는다. 사이트의 2026-08-18 공지 제목은 ‘브이월드 서비스 이용약관 개정 시행일정 연기 안내’로, 조사 시점 페이지의 표시 약관 외에 별도 시행된 개정 약관은 확인하지 못했다.

현재 앱의 외부 배경지도·건물 경로는 profile review 상수로 막고, 건물 API는 외부 호출 전 503과 `no-store`를 반환하도록 한다. 재개하려면 실제 사용할 인증키의 서비스 유형과 운영 승인, 저작권 표시, 저장·캐시의 서면 이용조건을 분리해 확인해야 한다. 국가데이터처의 독립 파일 경계 자료는 VWorld API 산출물이 아니므로 이 약관의 API 저장 제한을 적용하지 않는다.

## 추가 학교 좌표 후보 조사 — 2026-09-26

교육부 제공 자료와 공식 API 명세를 추가로 조사했으나 아래 후보는 현재 초·중·고·특수학교 좌표 원본을 대체하지 못한다. 신규 좌표를 취득하거나 공개 출처로 승격하지 않았다.

| 후보 | 공식 안내에서 확인한 범위 | 미채택 이유 |
|---|---|---|
| [교육부 대학교 주소기반 좌표정보](https://www.data.go.kr/data/15138981/fileData.do) | 교육부 직접 제공, 2025-11-26, 학교코드·주소·위도·경도, 이용허락범위 제한 없음 | 고등교육기관 자료로 이번 초·중·고·특수학교 모집단과 다름 |
| [교육부 커리어넷 학교정보](https://www.data.go.kr/data/15058917/openapi.do)와 [공식 응답 명세](https://www.career.go.kr/cnet/front/openapi/openApiSchoolCenter.do) | 교육부 제공·공공누리 1유형. 인증키 필수. 학교명·학교급·주소·학교급 내 식별번호 등의 응답 필드 | 공개 명세에 위도·경도와 KEDI/NEIS 대응이 수록되지 않아 좌표 결합 원본으로 채택하지 않음. 키 신청·발급은 수행하지 않음 |
| [교육부 유치원알리미 기본현황 API](https://e-childschoolinfo.moe.go.kr/openApi/openApiList.do) | 위도 `lttdcdnt`와 경도 `lngtcdnt` 응답 필드 확인 | 유치원은 이번 모집단에서 제외. 병설유치원 좌표를 이름만으로 초등학교에 전용하지 않음 |
| [교육부 학교알리미 소개](https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=340&boardSeq=97988&lev=0&m=0202&opType=N&page=56&s=moe) | 초·중·고·특수 등을 포함한 학교 공시 서비스와 주변 학교 검색 안내 | 일반 서비스 소개만으로 특정 좌표 파일의 공식 제공·저장·재배포 근거를 확인한 것은 아님 |

검색 결과에 나타난 민간 사업자의 NEIS 주소 기반 가공 좌표는 원천으로 사용하지 않았다. 위 기록은 제한한 후보들의 조사 결과이며, 공개된 모든 정부 좌표 자료의 부재를 증명하지 않는다.

## 입체 지도의 지형 음영

입체 지도(`public/world`)의 산 모양은 [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)(Mapzen·Tilezen, AWS Open Data)의 고도를 가공한 그림이다. 이 지역의 고도 원자료는 [제공처 안내](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)에 따라 USGS의 SRTM·GMTED2010과 NOAA의 ETOPO1이다. 지도 하단에 출처를 표시한다.

이 자료는 정부기관의 직접 제공 자료가 아니며 **배경 음영에만** 쓴다. 통계, 학교 위치, 시군 경계에는 쓰지 않고, 빛과 기둥은 산의 높이와 무관하게 평평한 바닥에서 시작한다. 시군 경계는 위 SGIS 자료로 만든 공개본을 그대로 쓴다. `npm run data:world`로 다시 만들며, 내려받은 고도 타일은 `data/raw/terrain`에 두고 Git에서 제외한다.

지도를 그리는 코드(`src/components/world`)는 [전북 교육지도](https://github.com/taehyeonglim/jb-edu-map)(MIT, Taehyeong Lim)의 것을 강원에 맞게 고쳤다.
