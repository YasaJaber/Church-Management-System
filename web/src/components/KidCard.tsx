'use client'

import ChildAvatar from './ChildAvatar'
import { DocumentTextIcon, PencilIcon, PhoneIcon, TrashIcon } from '@heroicons/react/24/outline'
import Card, { IconText } from '@/components/ui/Card'

interface Kid {
  _id: string
  name: string
  phone?: string
  notes?: string
  image?: string | null
  thumbnail?: string | null
  optimizedImage?: string | null
}

interface KidCardProps {
  kid: Kid
  onEdit?: (kid: Kid) => void
  onDelete?: (kidId: string) => void
}

export default function KidCard({ kid, onEdit, onDelete }: KidCardProps) {
  return (
    <Card padding="none" className="overflow-hidden transition-shadow hover:shadow-card-hover">
      {/* Card Header with Thumbnail */}
      <div className="p-4">
        <div className="flex items-start gap-3">
          {/* Thumbnail or Placeholder */}
          <ChildAvatar name={kid.name} image={kid.image} size="lg" border="border-2 border-gray-100 shadow-sm" />

          {/* Name and Details */}
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-gray-900 truncate text-lg">
              {kid.name}
            </h3>
            {kid.phone && (
              <p className="text-sm text-gray-500 mt-0.5">
                <IconText icon={PhoneIcon}>{kid.phone}</IconText>
              </p>
            )}
          </div>
        </div>

        {/* Notes */}
        {kid.notes && (
          <p className="mt-3 text-sm text-gray-600 line-clamp-2">
            <DocumentTextIcon className="ml-1 inline h-4 w-4" aria-hidden="true" />
            {kid.notes}
          </p>
        )}
      </div>

      {/* Action Buttons */}
      <div className="px-4 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-2">
        {/* Edit & Delete Buttons */}
        <div className="flex items-center gap-2">
          {onEdit && (
            <button
              onClick={() => onEdit(kid)}
              className="p-2 text-gray-500 hover:text-primary-600 hover:bg-primary-50 rounded-xl transition-colors"
              title="تعديل"
            >
              <PencilIcon className="w-5 h-5" />
            </button>
          )}
          {onDelete && (
            <button
              onClick={() => onDelete(kid._id)}
              className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
              title="حذف"
            >
              <TrashIcon className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </Card>
  )
}
