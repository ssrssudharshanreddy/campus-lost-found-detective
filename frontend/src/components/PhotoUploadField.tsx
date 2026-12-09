import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { validateImageFile } from '../utils/validation';

interface PhotoUploadFieldProps {
  imageFile: File | null;
  onFileChange: (file: File | null) => void;
  photoError: string;
  onErrorChange: (message: string) => void;
}

/** Accessible image picker with 4 MB validation, preview thumbnail, and clear action. */
export function PhotoUploadField({
  imageFile,
  onFileChange,
  photoError,
  onErrorChange,
}: PhotoUploadFieldProps) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [imageFile]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onErrorChange('');
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      onFileChange(null);
      return;
    }
    const validationError = validateImageFile(file);
    if (validationError) {
      onErrorChange(validationError);
      onFileChange(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }
    onFileChange(file);
  };

  const handleClear = () => {
    onFileChange(null);
    onErrorChange('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-semibold text-slate-900">
        Item Photo (Optional)
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          onChange={handleChange}
          aria-describedby={photoError ? `${hintId} ${errorId}` : hintId}
          aria-invalid={Boolean(photoError)}
          className="block w-full max-w-sm cursor-pointer rounded-lg border border-slate-300 bg-white text-xs text-slate-800 file:mr-3 file:cursor-pointer file:rounded-l-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-indigo-900 hover:file:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        />
        {imageFile ? (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
            <span>Clear Photo</span>
          </button>
        ) : null}
      </div>
      <p id={hintId} className="mt-1 text-xs text-slate-600">
        Accepted formats: PNG, JPG, JPEG, WEBP (up to 4 MB). Analyzed for color and visual cues.
      </p>
      {photoError ? (
        <p id={errorId} role="alert" className="mt-1 text-xs font-semibold text-rose-700">
          {photoError}
        </p>
      ) : null}

      {previewUrl && imageFile ? (
        <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <img
            src={previewUrl}
            alt={`Selected upload preview: ${imageFile.name}`}
            className="h-16 w-16 rounded-lg border border-slate-200 object-cover"
          />
          <div className="min-w-0 text-xs">
            <p className="truncate font-semibold text-slate-900">{imageFile.name}</p>
            <p className="tabular-nums text-slate-600">{(imageFile.size / 1024).toFixed(1)} KB</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
