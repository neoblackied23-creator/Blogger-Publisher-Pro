'use strict';
const s=require('./studio');
const categories=['fiction','general','education','health','finance','legal'];
const id={
 fiction:'Karya ini adalah fiksi. Tokoh, peristiwa, dan latar yang diciptakan untuk cerita bersifat imajinatif. Kemiripan yang tidak disengaja dengan orang atau peristiwa nyata merupakan kebetulan. Unsur sejarah atau fakta yang digunakan sebagai latar perlu dibedakan dari bagian fiksi.',
 general:'Buku ini disusun untuk memberikan informasi umum dan perspektif penulis. Informasi dapat berubah dan pembaca dianjurkan untuk memeriksa sumber yang relevan sebelum menggunakannya sebagai dasar keputusan.',
 education:'Materi ini ditujukan untuk pembelajaran dan informasi umum. Contoh dan latihan bersifat ilustratif; sesuaikan penerapannya dengan konteks dan periksa sumber yang relevan.',
 health:'Materi ini bersifat edukatif dan tidak menggantikan diagnosis, konsultasi, atau perawatan dari tenaga kesehatan yang berkualifikasi. Jangan mengubah pengobatan berdasarkan buku ini saja.',
 finance:'Materi ini bersifat informasi umum dan bukan rekomendasi investasi atau nasihat keuangan pribadi. Keputusan keuangan memerlukan pertimbangan risiko dan kondisi masing-masing; pertimbangkan bantuan penasihat yang berkualifikasi.',
 legal:'Materi ini memberikan informasi umum dan bukan nasihat hukum untuk keadaan tertentu. Hukum dapat berbeda menurut yurisdiksi dan berubah; konsultasikan perkara Anda dengan profesional yang berkualifikasi.'
};
const en={
 fiction:'This is a work of fiction. Characters, events, and settings created for the story are imaginative. Unintended resemblance to actual persons or events is coincidental. Historical or factual background should be distinguished from fictional elements.',
 general:'This book provides general information and the author’s perspective. Information may change; readers are encouraged to check relevant sources before relying on it for decisions.',
 education:'This material is intended for learning and general information. Examples and exercises are illustrative; adapt them to your context and check relevant sources.',
 health:'This material is educational and is not a substitute for diagnosis, consultation, or treatment from a qualified health professional. Do not change treatment based on this book alone.',
 finance:'This material provides general information, not investment recommendations or personal financial advice. Financial decisions require consideration of individual circumstances and risk; consider consulting a qualified advisor.',
 legal:'This material provides general information, not legal advice for specific circumstances. Laws vary by jurisdiction and may change; consult a qualified professional regarding your situation.'
};
function generate(a){const p=require('./longform').get(a),category=a.category|| (p.type==='novel'?'fiction':'general'),language=a.language|| (p.language.toLowerCase().startsWith('id')?'id':'en');if(!categories.includes(category)||!['id','en'].includes(language))s.fail('Template atau bahasa disclaimer tidak valid.');
 let disclaimer=(language==='id'?id:en)[category];
 if(a.aiNotice===true){if(p.aiGenerated)disclaimer+='\n\n'+(language==='id'?'Catatan produksi: proyek ini mencatat penggunaan teks yang dihasilkan AI.':'Production note: this project records AI-generated text.');else if(p.aiAssisted)disclaimer+='\n\n'+(language==='id'?'Catatan produksi: proyek ini mencatat penggunaan bantuan AI.':'Production note: this project records AI assistance.');}
 return {disclaimer,footerDisclaimer:language==='id'?(category==='fiction'?'Karya fiksi — lihat disclaimer buku.':'Informasi umum — lihat disclaimer buku.'):(category==='fiction'?'Fiction — see the book disclaimer.':'General information — see the book disclaimer.'),category,language,note:'Template yang dapat disunting; bukan jaminan atau pengganti nasihat profesional. Verifikasi kesesuaian dengan isi buku.'};
}
module.exports={categories,generate};
