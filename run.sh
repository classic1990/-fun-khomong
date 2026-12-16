#!/data/data/com.termux/files/usr/bin/bash

# หาตำแหน่งโฟลเดอร์โปรเจกต์อัตโนมัติ (แก้ปัญหาหาโฟลเดอร์ public ไม่เจอ)
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR" || exit 1

# ตั้งค่า PATH ให้มองเห็นเครื่องมือใน ~/.local/bin เสมอ
export PATH="$HOME/.local/bin:$PATH"

while true; do
    clear
    echo "========================================"
    echo "   🚛 Fun-Khomong Manager (Termux)"
    echo "========================================"
    echo " 1) 🌐 เปิดเว็บทดสอบ (localhost:5000)"
    echo " 2) ✅ ตรวจโค้ด & รันเทสต์ (npm run verify)"
    echo " 3) 🚀 อัปโหลดขึ้นออนไลน์ (Deploy Firebase)"
    echo " 4) 💾 สำรองข้อมูล & Push ขึ้น GitHub"
    echo " 5) 🤖 เปิดใช้งาน AI CLI (เช็กตัวที่มีในเครื่อง)"
    echo " 6) ❌ ออกจากโปรแกรม"
    echo "========================================"
    read -p "เลือกเมนู (1-6): " choice

    case $choice in
        1)
            echo ""
            echo "▶ กำลังเปิดเซิร์ฟเวอร์ที่ http://localhost:5000"
            echo "▶ เปิดเบราว์เซอร์แล้วเข้าลิงก์ด้านบนได้เลย (กด Ctrl+C เพื่อหยุด)"
            echo "----------------------------------------"
            (cd "$PROJECT_DIR/public" && python3 -m http.server 5000)
            read -p "กด Enter เพื่อกลับเมนูหลัก..."
            ;;
        2)
            echo ""
            echo "▶ กำลังรัน npm run verify (Lint + Test + Syntax)..."
            npm run verify
            echo "----------------------------------------"
            read -p "กด Enter เพื่อกลับเมนูหลัก..."
            ;;
        3)
            echo ""
            echo "▶ กำลังรันสคริปต์ Deploy..."
            if [ -f "$PROJECT_DIR/scripts/deploy.sh" ]; then
                bash "$PROJECT_DIR/scripts/deploy.sh"
            else
                echo "❌ ไม่พบไฟล์ scripts/deploy.sh"
            fi
            echo "----------------------------------------"
            read -p "กด Enter เพื่อกลับเมนูหลัก..."
            ;;
        4)
            echo ""
            echo "▶ สถานะไฟล์ที่เปลี่ยนแปลง:"
            git status -s
            echo ""
            read -p "พิมพ์ข้อความ Commit (เช่น update code): " msg
            if [ -n "$msg" ]; then
                git add .
                git commit -m "$msg"
                git push
                echo "✅ Push ขึ้น GitHub เรียบร้อย!"
            else
                echo "⚠️ ยกเลิกการ Push (ไม่ได้ใส่ข้อความ)"
            fi
            echo "----------------------------------------"
            read -p "กด Enter เพื่อกลับเมนูหลัก..."
            ;;
        5)
            echo ""
            echo "▶ กำลังค้นหา AI CLI ในเครื่อง..."
            if command -v devin >/dev/null 2>&1; then
                echo "✅ พบ Devin CLI กำลังเปิดใช้งาน..."
                devin
            elif command -v opencode >/dev/null 2>&1; then
                echo "✅ พบ OpenCode กำลังเปิดใช้งาน..."
                opencode
            elif command -v aider >/dev/null 2>&1; then
                echo "✅ พบ Aider กำลังเปิดใช้งาน..."
                aider
            else
                echo "❌ ยังไม่พบ AI CLI ในเครื่อง (devin เป็นลิงก์เสีย)"
                echo "💡 หากต้องการติดตั้ง Gemini CLI ให้รันคำสั่ง:"
                echo "   npm install -g @google/gemini-cli"
            fi
            echo "----------------------------------------"
            read -p "กด Enter เพื่อกลับเมนูหลัก..."
            ;;
        6)
            echo "ออกจากระบบเรียบร้อย 👋"
            exit 0
            ;;
        *)
            echo "❌ กรุณาเลือกเลข 1 ถึง 6 เท่านั้น"
            sleep 1
            ;;
    esac
done
