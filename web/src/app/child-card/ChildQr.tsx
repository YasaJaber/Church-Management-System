'use client'

import { useRef } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { ArrowDownTrayIcon, QrCodeIcon } from '@heroicons/react/24/outline'

interface Props {
  childId: string
  name: string
  className?: string
}

// The code only holds the link to this page, so reading it shows nothing without signing in.
export default function ChildQr({ childId, name, className }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const link = `${window.location.origin}/child-card/?child=${childId}`

  // A printable picture: the code with the child's name and class below it.
  const download = () => {
    const code = box.current?.querySelector('canvas')
    const canvas = document.createElement('canvas')
    const draw = canvas.getContext('2d')
    if (!code || !draw) return
    canvas.width = 600
    canvas.height = 720
    draw.fillStyle = '#fff'
    draw.fillRect(0, 0, 600, 720)
    draw.imageSmoothingEnabled = false
    draw.drawImage(code, 30, 10, 540, 540)
    draw.fillStyle = '#111827'
    draw.textAlign = 'center'
    draw.direction = 'rtl'
    draw.font = 'bold 40px Tajawal, Arial, sans-serif'
    draw.fillText(name, 300, 610, 560)
    draw.fillStyle = '#4b5563'
    draw.font = '30px Tajawal, Arial, sans-serif'
    draw.fillText(className || '', 300, 665, 560)
    const anchor = document.createElement('a')
    anchor.href = canvas.toDataURL('image/png')
    anchor.download = `QR - ${name}.png`
    anchor.click()
  }

  return (
    <div className="flex flex-col items-center gap-3 flex-shrink-0">
      {/* Always black on white: scanners cannot read an inverted code in dark mode. */}
      <div ref={box} className="rounded-lg border border-gray-200 overflow-hidden">
        <QRCodeCanvas
          value={link}
          size={540}
          level="M"
          marginSize={4}
          style={{ width: 160, height: 160, display: 'block' }}
          role="img"
          aria-label={`رمز QR لبطاقة ${name}`}
        />
      </div>
      <p className="flex items-center text-xs text-gray-500">
        <QrCodeIcon className="w-4 h-4 ml-1" />
        امسح الرمز لفتح بطاقة الطفل
      </p>
      <button
        type="button"
        onClick={download}
        className="flex items-center px-3 py-1 bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200 transition-colors text-sm"
      >
        <ArrowDownTrayIcon className="w-4 h-4 ml-1" />
        تحميل الـ QR
      </button>
    </div>
  )
}
