# Ward -> zone lists: Tamil Nadu Government Gazette Extraordinary No. 594

- **Source:** Tamil Nadu Government Gazette Extraordinary No. 594, Chennai, Tuesday, December 14, 2021, Part II—Section 2,
  Municipal Administration and Water Supply Department, notifications I–XVII (No. II(2)/MAWS/871(e-1 … e-17)/2021):
  the wards committees (zones) of 17 corporations and the wards each one comprises.
- **URL:** https://www.stationeryprinting.tn.gov.in/extraordinary/2021/594_Ex_II_2.pdf (Commissioner of Stationery
  and Printing, Chennai)
- **Date:** published 14 Dec 2021; downloaded 15 Oct 2026.
- **Licence:** a Government of Tamil Nadu gazette notification (an official public document, published by authority).
- **Files:** `tn_gazette_ex_594_2021.pdf` (as downloaded), `tn_gazette_ex_594_2021.txt` (`pdftotext -layout -enc UTF-8`),
  `tn_gazette_ex_594_2021.json` (made by `tools/parse_gazette_594.py`).

## How it is read
The table's two columns come out of the PDF interleaved, so each notification is read as two ordered streams (the ward
range cells and the committee names) and paired I, II, III … A corporation is accepted only when the number of ward lists
equals the number of committees the notification constitutes AND the lists are an exact partition of wards 1..N.
All 17 pass:

| Corporation | Wards | Zones (wards committees) |
|---|---|---|
| Greater Chennai | 200 | 15 (Thiruvottiyur … Shozhinganallur) |
| Madurai | 100 | 5: East, North, Central, South, West |
| Coimbatore | 100 | 5: North, East, South, West, Central |
| Tiruchirappalli | 65 | 5: I–V (no names in the Gazette) |
| Tirunelveli | 55 | 4: Thatchanallur, Palayamkottai, Melapalayam, Tirunelveli |
| Salem | 60 | 4: Suramangalam, Asthampatti, Ammapettai, Kondalampatti |
| Tiruppur | 60 | 4: I–IV |
| Erode | 60 | 4: I–IV |
| Vellore | 60 | 4: I–IV |
| Thoothukudi | 60 | 4: North, West, East, South |
| Thanjavur | 51 | 4: I–IV |
| Dindigul | 48 | 4: East, West, North, South |
| Hosur | 45 | 4: I–IV |
| Avadi | 48 | 4: I–IV |
| Cuddalore | 45 | 4: I–IV |
| Kancheepuram | 51 | 4: I–IV |
| Karur | 48 | 4: I–IV |

A zone without a name in the Gazette is called "Zone I", "Zone II" … in the app.
