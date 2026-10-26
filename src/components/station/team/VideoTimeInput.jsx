"use client";

import { TimePicker } from "antd";
import dayjs from "dayjs";

const zeroTime = dayjs("2000-01-01T00:00:00");

export default function VideoTimeInput({
  value,
  onChange,
  label,
  disabled,
  ...pickerProps
}) {
  const seconds = value == null ? null : Math.floor(Number(value) / 1000);
  const time =
    seconds == null
      ? null
      : zeroTime
          .hour(Math.floor(seconds / 3600))
          .minute(Math.floor(seconds / 60) % 60)
          .second(seconds % 60);

  return (
    <TimePicker
      {...pickerProps}
      aria-label={label}
      value={time}
      defaultOpenValue={zeroTime}
      disabled={disabled}
      format="HH:mm:ss"
      placeholder="时:分:秒"
      inputReadOnly
      needConfirm={false}
      showNow={false}
      previewValue={false}
      style={{ width: "100%" }}
      onChange={(nextTime) =>
        onChange?.(
          nextTime == null
            ? null
            : (nextTime.hour() * 3600 +
                nextTime.minute() * 60 +
                nextTime.second()) * 1000,
        )
      }
    />
  );
}
