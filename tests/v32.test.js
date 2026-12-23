import {test} from "node:test";
import assert from "node:assert/strict";
import {parseInvitation} from "../dist/invitation-parser.js";
test("Vietnamese card with labeled couple, date, time and venue",()=>{
 const r=parseInvitation("CHÚ RỂ: NGUYỄN VĂN NAM\nCÔ DÂU: LÊ NGỌC MAI\nTIỆC CƯỚI\nVào lúc 18 giờ 30\nChủ Nhật ngày 27 tháng 12 năm 2026\nTại Nhà hàng Hoa Mai\n123 Đường Nguyễn Văn Linh, Quận 7, TP.HCM");
 assert.deepEqual(r,{title:"NGUYỄN VĂN NAM & LÊ NGỌC MAI",date:"2026-12-27",time:"18:30",address:"Nhà hàng Hoa Mai, 123 Đường Nguyễn Văn Linh, Quận 7, TP.HCM",ambiguousDate:false})
});
test("Recognizes names joined over lines, numeric date and evening time",()=>{
 const r=parseInvitation("Nguyễn Văn An\n&\nLê Ngọc Mai\nTIỆC CƯỚI\n18h00\n27/12/2026\nĐịa chỉ: 12 Đường Lê Lợi, Quận 1");
 assert.equal(r.title,"Nguyễn Văn An & Lê Ngọc Mai");assert.equal(r.date,"2026-12-27");assert.equal(r.time,"18:00");assert.equal(r.address,"12 Đường Lê Lợi, Quận 1");
});
test("Refuses to guess missing year, invalid date, unlabeled lunar date, ambiguous dates, parents",()=>{
 for(const s of ["Ngày 12 tháng 12","31/02/2026","Ngày 17 tháng 11 năm 2026 (âm lịch)","27/12/2026\n28/12/2026"])assert.equal(parseInvitation(s).date,"");
 assert.equal(parseInvitation("27/12/2026\n28/12/2026").ambiguousDate,true);
 assert.equal(parseInvitation("Ông Nguyễn Văn A & Bà Trần Thị B").title,"");
});
test("Prefers explicit party date over separate ceremony and avoids ancillary locations",()=>{
 const r=parseInvitation("LỄ VU QUY\nNgày 20 tháng 12 năm 2026\nTại tư gia\nTIỆC CƯỚI\nNgày 27 tháng 12 năm 2026\n18h30\nTại Nhà hàng Hoa Mai");
 assert.equal(r.date,"2026-12-27");assert.equal(r.address,"Nhà hàng Hoa Mai");
});
test("Valid Maps links only; can still use address",()=>{
 assert.equal(parseInvitation("https://maps.app.goo.gl/abc").address,"https://maps.app.goo.gl/abc");
 assert.equal(parseInvitation("https://example.test/abc").address,"");
});
