import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIxbrlFinancials } from "@/lib/radar/bolagsverketIxbrl";

describe("parseIxbrlFinancials", () => {
  it("parses scaled and unscaled Nettoomsattning with period selection", () => {
    const xhtml = `<?xml version="1.0"?>
<html xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
      xmlns:xbrli="http://www.xbrl.org/2003/instance">
  <xbrli:context id="PERIOD0">
    <xbrli:period>
      <xbrli:startDate>2021-01-01</xbrli:startDate>
      <xbrli:endDate>2021-12-31</xbrli:endDate>
    </xbrli:period>
  </xbrli:context>
  <xbrli:context id="PERIOD1">
    <xbrli:period>
      <xbrli:startDate>2020-01-01</xbrli:startDate>
      <xbrli:endDate>2020-12-31</xbrli:endDate>
    </xbrli:period>
  </xbrli:context>
  <ix:nonFraction name="se-gen-base:Nettoomsattning" contextRef="PERIOD0"
    unitRef="SEK" scale="0" format="ixt:numspacecomma">110 924 532</ix:nonFraction>
  <ix:nonFraction name="se-gen-base:Nettoomsattning" contextRef="PERIOD1"
    unitRef="SEK" scale="0">88 830 161</ix:nonFraction>
  <ix:nonFraction name="se-gen-base:Rorelseresultat" contextRef="PERIOD0"
    unitRef="SEK" scale="0">14 742 647</ix:nonFraction>
  <ix:nonFraction name="se-gen-base:AretsResultat" contextRef="PERIOD0"
    unitRef="SEK" scale="0">8 849 378</ix:nonFraction>
  <ix:nonFraction name="se-gen-base:MedelantaletAnstallda" contextRef="PERIOD0"
    unitRef="antal" scale="0">43,00</ix:nonFraction>
</html>`;

    const parsed = parseIxbrlFinancials(xhtml, "2021-12-31");
    expect(parsed.periodEnd).toBe("2021-12-31");
    expect(parsed.revenueSek).toBe(110_924_532);
    expect(parsed.operatingProfitSek).toBe(14_742_647);
    expect(parsed.profitSek).toBe(8_849_378);
    expect(parsed.employeeCount).toBe(43);
  });

  it("applies scale and negative sign", () => {
    const xhtml = `<?xml version="1.0"?>
<html xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
      xmlns:xbrli="http://www.xbrl.org/2003/instance">
  <xbrli:context id="period0">
    <xbrli:period>
      <xbrli:startDate>2016-01-01</xbrli:startDate>
      <xbrli:endDate>2016-12-31</xbrli:endDate>
    </xbrli:period>
  </xbrli:context>
  <ix:nonFraction name="se-gen-base:Nettoomsattning" contextRef="period0"
    unitRef="SEK" scale="3">2 650</ix:nonFraction>
  <ix:nonFraction name="se-gen-base:AretsResultat" contextRef="period0"
    unitRef="SEK" scale="3" sign="-">120</ix:nonFraction>
</html>`;
    const parsed = parseIxbrlFinancials(xhtml);
    expect(parsed.revenueSek).toBe(2_650_000);
    expect(parsed.profitSek).toBe(-120_000);
  });

  it("parses real downloaded Logimark report when present", () => {
    let xhtml: string;
    try {
      xhtml = readFileSync("scripts/_tmp_bv_doc/5566281001.xhtml", "utf8");
    } catch {
      return;
    }
    const parsed = parseIxbrlFinancials(xhtml, "2021-12-31");
    expect(parsed.revenueSek).toBe(110_924_532);
    expect(parsed.profitSek).toBe(8_849_378);
    expect(parsed.operatingProfitSek).toBe(14_742_647);
    expect(parsed.employeeCount).toBe(43);
  });
});
