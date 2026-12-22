# គម្រោង API ទស្សនាវដ្ដី សម្រាប់ website ជាតិ

Dec 22, 2026 · @Ron Raksmey

បណ្ណាល័យ PTEC មាន API តាមស្តង់ដារ OAI-PMH ស្រាប់ ដែល website ជាតិអាចប្រើទាញយកអត្ថបទ។ ប៉ុន្តែទិន្នន័យទស្សនាវដ្ដីក្នុងនោះនៅខ្វះច្រើន។ គម្រោងនេះបំពេញចន្លោះនោះ ហើយបន្ថែម JSON API សាមញ្ញមួយ។

## របៀបដំណើរការ

*Diagram: Website ជាតិទាញទិន្នន័យពីប្រភពនីមួយៗ ហើយ PDF នៅកន្លែងដើម (លំហូរទិន្នន័យពីប្រភពទៅ website ជាតិ)*

+ បណ្ណាល័យ PTEC · API ក្នុងគម្រោងនេះ
+ Journals របស់ក្រសួង · ឧ. CJES, CER
+ Journals ស្ថាប័នផ្សេង · ឧ. website ប្រើ OJS
+ Website journals ជាតិ · ប្រមូល ពិនិត្យស្ទួន · និងឱ្យស្វែងរករួម
+ អ្នកអាន
+ បណ្ណាល័យ PTEC → Website journals ជាតិ: ព័ត៌មានអត្ថបទ
+ Journals របស់ក្រសួង → Website journals ជាតិ
+ Journals ស្ថាប័នផ្សេង → Website journals ជាតិ
+ Website journals ជាតិ → អ្នកអាន
+ អ្នកអាន → Journals ស្ថាប័នផ្សេង: អានអត្ថបទពេញនៅ website ដើម

Website ជាតិទាញតែព័ត៌មានអត្ថបទ (ចំណងជើង អ្នកនិពន្ធ សេចក្ដីសង្ខេប DOI) តាមកាលវិភាគ។ អ្នកអានចុចតំណមក website ដើម ដើម្បីអានអត្ថបទពេញ។

វិធីនេះស្រដៀង Garuda របស់ឥណ្ឌូនេស៊ី ដែល[ប្រមូលព័ត៌មានពី website journal នីមួយៗ ជាធម្មតាតាម OAI-PMH ហើយមិនផ្ទុកអត្ថបទពេញ](https://casrai.org/guides/garuda-kemdikbud-indonesia-national-journal-article-index)។

គម្រោងនេះសន្មតថា បណ្ណាល័យ PTEC **ផ្ដល់ទិន្នន័យ** ហើយក្រសួងបង្កើត និងគ្រប់គ្រង website ជាតិ។ បើក្រសួងចង់ឱ្យ PTEC បង្កើត website រួមនោះដែរ វាជាគម្រោងមួយផ្សេងទៀត។

## អ្វីមានស្រាប់ និងអ្វីនៅខ្វះ

Code បច្ចុប្បន្នមាន API ពីរ៖ `/api/oai` (OAI-PMH) និង `/api/export/publications` (JSON, XML, BibTeX, RIS)។ ទាំងពីរបើកជាសាធារណៈ។ ខាងក្រោមជាចំណុចដែលត្រូវកែមុនឱ្យក្រសួងប្រើ។

| ចំណុចខ្វះ | ផលប៉ះពាល់ | ដំណោះស្រាយ |
| --- | --- | --- |
| OAI ដាក់ឈ្មោះ PTEC ជាអ្នកបោះពុម្ពគ្រប់អត្ថបទ | អត្ថបទរបស់អ្នកបោះពុម្ពផ្សេងបង្ហាញខុសម្ចាស់ | ប្រើអ្នកបោះពុម្ពពិតរបស់ journal |
| OAI ដាក់ឈ្មោះ journal ក្នុងប្រធានបទ ហើយគ្មាន volume, issue, ទំព័រ, ISSN, DOI | Website ជាតិមិនអាចរៀបតាម journal ឬពិនិត្យស្ទួន | បន្ថែម fields ទាំងនេះ |
| OAI គ្មាន licence ក្នុងទិន្នន័យ | ក្រសួងមិនដឹងថាអាចប្រើអ្វីបាន | បន្ថែម licence និងស្ថានភាពសិទ្ធិ |
| តម្រង licence របស់ OAI ទទួលអត្ថបទ “© …” ដែលមិនសរសេរ “all rights reserved” | អត្ថបទរក្សាសិទ្ធិអាចចូលក្នុង feed ខុស | ប្រើច្បាប់សិទ្ធិដូចប៊ូតុង Download |
| ចំណងជើង និងសេចក្ដីសង្ខេបខ្មែរមិនចេញក្នុង API | Website ជាតិខ្វះភាសាខ្មែរ | ផ្ដល់ខ្មែរ និងអង់គ្លេសដាច់ពីគ្នា |
| គ្មាន API សម្រាប់បញ្ជី journal, volume និង issue | មិនអាចបង្កើតទំព័រ journal | បន្ថែម JSON API |
| API មិនប្រាប់ពេលអត្ថបទត្រូវបានដកចេញ | អត្ថបទចាស់នៅសល់លើ website ជាតិ | កត់ត្រា និងប្រាប់ការដកចេញ |
| `robots.txt` ហាម `/api` ទាំងមូល | កម្មវិធីប្រមូលខ្លះដែលគោរព robots អាចឈប់ | អនុញ្ញាតតែផ្លូវ API សាធារណៈ |

## ទិន្នន័យដែល API ផ្ដល់

ផ្លូវសំខាន់គឺ **OAI-PMH** ព្រោះ website ជាតិអាចប្រើវិធីដដែលជាមួយ journal ផ្សេងៗ។ **JSON API** ជាជម្រើសងាយសម្រាប់ developer ហើយផ្ដល់ទិន្នន័យលម្អិតជាង។

| Address | ផ្ដល់អ្វី | ស្ថានភាព |
| --- | --- | --- |
| `/api/oai` | អត្ថបទទាំងអស់ដែលអនុញ្ញាតឱ្យចែករំលែក | មានហើយ ត្រូវកែ |
| `/api/v1/journals` | បញ្ជី journal៖ ឈ្មោះ ISSN អ្នកបោះពុម្ព ប្រធានបទ cover | ថ្មី |
| `/api/v1/journals/{slug}/issues` | Volume និង issue របស់ journal | ថ្មី |
| `/api/v1/articles?journal=&updated_since=&page=` | អត្ថបទថ្មី ឬទើបកែ | ថ្មី |
| `/api/v1/articles/{slug}` | អត្ថបទមួយ | ថ្មី |

អត្ថបទនីមួយៗមាន fields ទាំងនេះ បើបណ្ណាល័យមានទិន្នន័យ៖

- **អត្ថបទ៖** ចំណងជើង និងសេចក្ដីសង្ខេប (ខ្មែរ និងអង់គ្លេស) ពាក្យគន្លឹះ ភាសា ប្រភេទ ថ្ងៃផ្សាយ
- **អ្នកនិពន្ធ៖** ឈ្មោះខ្មែរ និងអង់គ្លេស ORCID ស្ថាប័ន។ **អ៊ីមែលមិនចេញទេ**
- **ទីតាំង៖** journal, ISSN, volume, issue, ទំព័រ
- **តំណ៖** DOI ទំព័រអត្ថបទ និង PDF បើមានសិទ្ធិ
- **សិទ្ធិ៖** licence និងម្ចាស់សិទ្ធិ
- **បច្ចេកទេស៖** លេខសម្គាល់មិនប្ដូរ និងថ្ងៃកែចុងក្រោយ

ឧទាហរណ៍ JSON (ទិន្នន័យគំរូ)៖

```json
{
  "id": "oai:library.ptec.edu.kh:publication/sample-article",
  "title": { "km": "ចំណងជើងគំរូ", "en": "Sample title" },
  "authors": [{ "name": "Sample Author", "name_km": "អ្នកនិពន្ធគំរូ", "orcid": null }],
  "journal": { "title": "Sample Journal", "issn": null, "volume": "1", "issue": "2" },
  "doi": null,
  "license": "CC BY 4.0",
  "url": "https://library.ptec.edu.kh/journals/articles/sample-article",
  "pdf_url": "https://library.ptec.edu.kh/journals/articles/sample-article/fulltext.pdf",
  "updated_at": "2026-12-22T00:00:00Z"
}
```

## សិទ្ធិ និង PDF

បណ្ណាល័យជ្រើសរើសថា journal ណាត្រូវចូល website ជាតិ។ អត្ថបទពីបរទេស ដូចជា Journal of Chemical Education របស់ American Chemical Society មិនគួរចូលទេ ព្រោះវាមិនមែនជា journal កម្ពុជា។

- **ជ្រើសតាម journal៖** បន្ថែមប៊ូតុង “ចែករំលែកទៅ website ជាតិ” ក្នុង admin/journals។ តម្លៃដើមគឺបិទ។
- **PDF៖** API ផ្ដល់តំណ PDF តែពេលមាន licence ឬការអនុញ្ញាតឱ្យចែកចាយ។ បើគ្មាន ផ្ដល់តែតំណទៅទំព័រអត្ថបទ។
- **កុំផ្ញើស្ទួន៖** បើស្ថាប័នដើមផ្ញើ journal របស់ខ្លួនទៅក្រសួងផ្ទាល់ បណ្ណាល័យមិនគួរផ្ញើវាម្ដងទៀតទេ។
- **មិនត្រូវការ API key៖** ទិន្នន័យទាំងនេះជាសាធារណៈលើ website ស្រាប់។ ដែនកំណត់បច្ចុប្បន្ន 30 requests ក្នុងមួយនាទី គ្រប់គ្រាន់ ព្រោះ OAI ផ្ដល់ 50 អត្ថបទក្នុងមួយ request។

## ជំហានការងារ

ជំហាន 1 អាចធ្វើបានមុនក្រសួងសម្រេចអ្វីទាំងអស់ ព្រោះវាជួយ BASE, CORE និង OpenAIRE ដែរ។

1. **កែ OAI ដែលមានស្រាប់។** អ្នកបោះពុម្ព journal, volume, issue, ISSN, DOI, licence, ភាសាខ្មែរ និង `robots.txt`។ មិនត្រូវប្ដូរ database។
2. **ជ្រើស journal សម្រាប់ចែករំលែក។** ប៊ូតុងក្នុង admin និង column ថ្មីមួយក្នុង table `journals`។
3. **បង្កើត JSON API v1។** Journals, issues និង articles ព្រមទាំងឯកសារណែនាំសម្រាប់ developer។
4. **កត់ត្រាអត្ថបទដែលដកចេញ។** ត្រូវការ table តូចមួយ ដើម្បីឱ្យ website ជាតិលុបតាម។
5. **សាកល្បងជាមួយក្រសួង។** ក្រសួងទាញទិន្នន័យសាកល្បង រួចយើងកែតាមតម្រូវការ មុនប្រើពិត។

ការងារសំខាន់ស្របគ្នាគឺ **ទិន្នន័យ**។ បណ្ណាល័យមានអត្ថបទតែមួយនៅពេលនេះ ហើយវាមកពី journal បរទេស។ ដូច្នេះ បើគ្មានអត្ថបទកម្ពុជាបន្ថែម API នឹងគ្មានអ្វីផ្ញើទៅ website ជាតិទេ។

## សំណួរសម្រាប់ក្រសួង

- [ ] Website ជាតិនឹងទាញទិន្នន័យតាម OAI-PMH, JSON ឬទាំងពីរ?
- [ ] ក្រសួងចង់បានតែព័ត៌មានអត្ថបទ និងតំណ ឬចង់រក្សាទុក PDF ដែរ?
- [ ] Journal ប្រភេទណាអាចចូល? ឧ. ត្រូវមាន ISSN ឬ peer review ដែរឬទេ?
- [ ] Journal ដែលមាន website ផ្ទាល់ខ្លួន ត្រូវផ្ញើផ្ទាល់ ឬតាមបណ្ណាល័យ PTEC?
- [ ] អ្នកណាជាអ្នកទទួលខុសត្រូវផ្នែកបច្ចេកទេសរបស់ក្រសួង?

## ប្រភព

- [OAI-PMH 2.0](https://openarchives-new.library.cornell.edu/OAI/2.0/openarchivesprotocol.htm)៖ ច្បាប់អំពីទម្រង់ទិន្នន័យ ការទាញតាមថ្ងៃ និងអត្ថបទដែលដកចេញ
- [DOAJ OAI-PMH](https://doaj.org/docs/oai-pmh/)៖ ឧទាហរណ៍ feed ដែលមាន ISSN, volume, issue, DOI និងស្ថាប័នអ្នកនិពន្ធ
- [Garuda](https://casrai.org/guides/garuda-kemdikbud-indonesia-national-journal-article-index)៖ ការពន្យល់ពីភាគីទីបី អំពី website journals ជាតិរបស់ឥណ្ឌូនេស៊ី
- [CJES](https://cjes-dsrmoeys.com/page/2/)៖ journal របស់ក្រសួងអប់រំ យុវជន និងកីឡា
- Code របស់បណ្ណាល័យ៖ `app/api/oai`, `lib/oai`, `lib/metadata-exports`, `lib/publications/access.ts`, `app/robots.ts`

ការវាយតម្លៃ API ផ្អែកលើការអាន code។ API លើ website ផ្ទាល់មិនទាន់បានសាកល្បងទេ។
