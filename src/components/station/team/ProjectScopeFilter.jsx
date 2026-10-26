"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Radio } from "antd";

const options = [
  { value: "all", label: "全部项目" },
  { value: "participating", label: "我参与的" },
  { value: "published", label: "我发布的" },
];

export default function ProjectScopeFilter({ scope, status }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Radio.Group
      aria-label="项目范围"
      aria-busy={pending}
      name="project-scope"
      optionType="button"
      buttonStyle="solid"
      options={options}
      value={scope}
      disabled={pending}
      onChange={(event) => {
        const params = new URLSearchParams({
          scope: event.target.value,
          ...(status ? { status } : {}),
          page: "1",
        });
        startTransition(() => {
          router.push(`/station/projects?${params}`, { scroll: false });
        });
      }}
    />
  );
}
