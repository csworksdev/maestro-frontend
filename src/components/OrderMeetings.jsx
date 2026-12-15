import React from "react";
import { Icon } from "@iconify/react";
import Tooltip from "@/components/ui/Tooltip";

const MeetingStatus = ({ label, icon }) => (
  <Tooltip placement="top" arrow content={label}>
    <div
      className="w-full border-b border-b-gray-500 border-opacity-10 py-2 text-sm last:mb-0 cursor-pointer first:rounded-t last:rounded-b flex space-x-2 items-center rtl:space-x-reverse"
      role="img"
      aria-label={label}
    >
      <span className="text-base">
        <Icon icon={icon} color="green" style={{ height: "20px", width: "20px" }} />
      </span>
    </div>
  </Tooltip>
);

export default function OrderMeetings({ meetings }) {
  if (!meetings?.length) return <span>-</span>;
  const unique = new Map(meetings.map((item) => [item.meet, item]));

  return (
    <div className="flex flex-col">
      {[...unique.values()].sort((a, b) => a.meet - b.meet).map((item) => (
        <div key={item.meet} className="flex flex-row text-center justify-center text-nowrap items-center gap-1">
          {item.real_date ? (
            <>
              <span>{item.meet}. {item.real_date}</span>
              <span>{item.is_presence && <MeetingStatus label="Sudah Absen" icon="heroicons-outline:check" />}</span>
              <span>{item.is_paid && <MeetingStatus label="Sudah dibayar" icon="heroicons-outline:currency-dollar" />}</span>
            </>
          ) : "[...]"}
        </div>
      ))}
    </div>
  );
}

export const orderMeetingsColumn = (accessor) => ({
  Header: "Pertemuan",
  accessor,
  width: 200,
  maxWidth: 320,
  tightHorizontalSpacing: false,
  bodyCellAlign: "left",
  Cell: ({ cell }) => <OrderMeetings meetings={cell.value} />,
});
