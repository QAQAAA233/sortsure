# Where the raw data comes from

| File | Source | Licence | Retrieved |
|---|---|---|---|
| `toronto_waste_wizard.json` | City of Toronto Open Data, "Waste Wizard" lookup table, resource "Waste Wizard Data from TOwaste App" (JSON, data version 2023-11-27). Page: https://open.toronto.ca/dataset/waste-wizard-lookup-table/ | Open Government Licence - Toronto, https://open.toronto.ca/open-data-license/ | 2026-12-06 |
| `taipei_raw.csv` | Taipei City Government, Department of Environmental Protection, "臺北市資源回收分類方式" (Taipei City Recycling Classification Method), Government Open Data Platform dataset 121240 (CSV, Big5). Page: https://data.gov.tw/dataset/121240 | Open Government Data License, version 1.0 (政府資料開放授權條款－第1版), https://data.gov.tw/license | 2026-12-06 |

`npm run import` turns both files into `data/rulesets/*.json`. The SHA-256 of each raw file is stored in the rule set it produced.
