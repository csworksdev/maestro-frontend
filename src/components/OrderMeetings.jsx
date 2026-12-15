import React from "react";
import { Icon } from "@iconify/react";
import Tooltip from "@/components/ui/Tooltip";

const MeetingStatus = ({ label, icon }) => (
  <Tooltip placement="top" arrow content={label}>
    <span className="flex items-center py-2" role="img" aria-label={label}>
      <Icon icon={icon} color="green" width={20} height={20} />
    </span>
  </Tooltip>
);

export default function OrderMeetings({ meetings }) {
  if (!meetings?.length) return <span>-</span>;
  const unique = new Map(meetings.map((item) => [item.meet, item]));

  return (
    <div className="flex flex-col">
      {[...unique.values()].sort((a, b) => a.meet - b.meet).map((item) => (
        <div key={item.meet} className="flex items-center justify-center gap-1 whitespace-nowrap">
          {item.real_date ? (
            <>
              <span>{item.meet}. {item.real_date}</span>
              {item.is_presence && <MeetingStatus label="Sudah Absen" icon="heroicons-outline:check" />}
              {item.is_paid && <MeetingStatus label="Sudah dibayar" icon="heroicons-outline:currency-dollar" />}
            </>
          ) : "[...]"}
        </div>
      ))}
    </div>
  );
}
