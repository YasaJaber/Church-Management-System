'use client'

import React, { useState } from 'react'
import { toast } from 'react-hot-toast'
import { attendanceExportService } from '@/services/attendanceExportService'
import { generateAttendancePDF } from '@/utils/exportToPDF'
import { ButtonLoader } from '@/components/ui/Loader'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'

export const ExportAttendanceTeacher: React.FC = () => {
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const handleExport = async () => {
    // التحقق من التواريخ
    if (!fromDate || !toDate) {
      toast.error('الرجاء اختيار التاريخ من وإلى')
      return
    }

    if (new Date(fromDate) > new Date(toDate)) {
      toast.error('تاريخ البداية يجب أن يكون قبل تاريخ النهاية')
      return
    }

    try {
      setIsLoading(true)
      
      // جلب البيانات من API
      const response = await attendanceExportService.getTeacherAttendance({
        fromDate,
        toDate
      })

      // إنشاء PDF
      if (response.success && response.data) {
        const recordsCount = response.data.records?.length || 0
        await generateAttendancePDF({
          className: response.data.className,
          fromDate,
          toDate,
          records: response.data.records
        })
        
        if (recordsCount === 0) {
          toast.success('تم إنشاء التقرير - لا توجد سجلات في الفترة المحددة', {
            duration: 4000,
          })
        } else {
          const absentCount = response.data.records.filter((r: { status: string }) => r.status === 'absent').length
          const presentCount = response.data.records.filter((r: { status: string }) => r.status === 'present').length
          toast.success(`تم التصدير: ${presentCount} حضور، ${absentCount} غياب`)
        }
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'فشل في تصدير التقرير'
      toast.error(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card>
      <h2 className="text-2xl font-bold mb-6 text-gray-800">تصدير تقرير الغياب</h2>
      
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            من تاريخ
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            placeholder="اختر التاريخ"
            aria-label="من تاريخ"
            className="input-field"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            إلى تاريخ
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            placeholder="اختر التاريخ"
            aria-label="إلى تاريخ"
            className="input-field"
          />
        </div>

        <Button className="w-full" onClick={handleExport} disabled={isLoading}>
          {isLoading ? <ButtonLoader>جاري التصدير...</ButtonLoader> : 'تصدير PDF'}
        </Button>
      </div>
    </Card>
  )
}
