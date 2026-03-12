import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useStoredMedia } from '../utils/avatarStore';

export function initialsFromName(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) {
    return 'U';
  }
  return cleaned
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

export function AvatarBadge({
  name,
  src = '',
  size = 40,
  square = false,
  className = '',
}) {
  const initials = initialsFromName(name);

  return (
    <div
      className={`crm-avatar-badge ${square ? 'is-square' : ''} ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-label={name || 'Avatar'}
    >
      {src ? (
        <img src={src} alt={name || 'Avatar'} />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
}

export function AvatarUploader({
  mediaKey,
  name,
  square = false,
  size = 88,
  label = 'Upload image',
}) {
  const [src, setSrc] = useStoredMedia(mediaKey);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef(null);

  const onFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload an image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError('Image must be under 2MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setUploadError('');
      setSrc(String(reader.result || ''));
    };
    reader.onerror = () => {
      setUploadError('Could not read image.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="crm-avatar-uploader">
      <AvatarBadge name={name} src={src} size={size} square={square} />
      <div className="crm-avatar-uploader-actions">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={onFileChange}
          hidden
        />
        <button
          type="button"
          className="btn-secondary"
          onClick={() => fileInputRef.current?.click()}
        >
          <ImagePlus size={14} />
          {label}
        </button>
        {src ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSrc('')}
          >
            <Trash2 size={14} />
            Remove
          </button>
        ) : null}
        {uploadError ? <p className="crm-form-error">{uploadError}</p> : null}
      </div>
    </div>
  );
}
