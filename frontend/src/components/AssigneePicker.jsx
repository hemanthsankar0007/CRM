import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AvatarBadge } from './AvatarBadge';

export default function AssigneePicker({
  users = [],
  value = '',
  onChange,
  placeholder = 'Assign to employee',
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const closeOnOutside = (event) => {
      if (!wrapperRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', closeOnOutside);
    return () => window.removeEventListener('mousedown', closeOnOutside);
  }, []);

  const selected = useMemo(
    () => users.find((user) => user.id === value) || null,
    [users, value],
  );

  return (
    <div className="crm-assignee-picker" ref={wrapperRef}>
      <button
        type="button"
        className="field crm-assignee-trigger"
        onClick={() => setOpen((previous) => !previous)}
      >
        <div className="crm-inline-user">
          <AvatarBadge name={selected?.name || 'Unassigned'} size={30} />
          <span>{selected?.name || placeholder}</span>
        </div>
        <ChevronDown size={14} />
      </button>

      {open ? (
        <div className="crm-assignee-dropdown">
          <button
            type="button"
            className="crm-assignee-option"
            onClick={() => {
              onChange?.('');
              setOpen(false);
            }}
          >
            <AvatarBadge name="Unassigned" size={30} />
            <span>Unassigned</span>
          </button>
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              className="crm-assignee-option"
              onClick={() => {
                onChange?.(user.id);
                setOpen(false);
              }}
            >
              <AvatarBadge name={user.name} size={30} />
              <div>
                <p>{user.name}</p>
                <small>{user.role}</small>
              </div>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
