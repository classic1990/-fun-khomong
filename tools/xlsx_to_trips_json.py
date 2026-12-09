#!/usr/bin/env python3
"""แปลงรายงานเที่ยวรถโม่ปูน (.xlsx) เป็น trips-import.json สำหรับนำเข้าแอป Fun-Khomong"""
import json
import os
import re
import sys
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else None
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'data', 'trips-import.json')
SHEET = 'ข้อมูลเต็ม (15 คอลัมน์)'

FIELDS = ['date', 'tripNo', 'origin', 'destination', 'ticketNo',
          'leaveTime', 'leaveOdo', 'arriveTime', 'arriveOdo', 'loadedDist',
          'pourStart', 'pourEnd', 'returnTime', 'returnOdo', 'cubes']


def s(v):
    if v is None:
        return ''
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def main():
    wb = openpyxl.load_workbook(SRC, data_only=True)
    ws = wb[SHEET]
    # หาบรรทัดหัวตาราง (คอลัมน์แรก = 'ว/ด/ป') อัตโนมัติ
    header_row = None
    for i, row in enumerate(ws.iter_rows(min_row=1, max_row=10, values_only=True), start=1):
        if row and s(row[0]) == 'ว/ด/ป':
            header_row = i
            break
    if header_row is None:
        raise SystemExit('ไม่พบแถวหัวตารางในชีต ' + SHEET)

    trips = []
    for row in ws.iter_rows(min_row=header_row + 1, values_only=True):
        # ข้ามแถวว่าง/แถวรวม
        if not row or not row[0] or 'รวม' in s(row[0]):
            continue
        vals = {f: s(row[i]) for i, f in enumerate(FIELDS)}
        if not vals['date']:
            continue
        # บังคับ origin = Plant ตามระบบ
        vals['origin'] = 'Plant'
        vals['synced'] = False
        vals['remark'] = ''
        trips.append(vals)

    for i, t in enumerate(trips, 1):
        t['id'] = f'imp-xlsx-{i:03d}'

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(trips, f, ensure_ascii=False, indent=2)

    cubes = sum(float(t['cubes']) for t in trips if t['cubes'])
    print(f'เขียน {OUT}: {len(trips)} เที่ยว, รวม {cubes:g} คิว')


if __name__ == '__main__':
    if not SRC:
        print('usage: python3 xlsx_to_trips_json.py <input.xlsx> [output.json]')
        sys.exit(1)
    main()
