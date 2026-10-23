"use client";

import { useState, useTransition } from "react";
import { Alert, App, Select, Table } from "antd";

const roles = [
  { value: "guest", label: "游客 / 无权限" },
  { value: "user", label: "普通用户" },
  { value: "member", label: "字幕组成员" },
  { value: "admin", label: "管理员" },
];
const joinedLabel = (value) =>
  value && !Number.isNaN(new Date(value).getTime())
    ? new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone: "Asia/Shanghai",
      }).format(new Date(value))
    : "—";

export default function MembersTable({ users, currentUserId, onRoleChange }) {
  const [updatingUser, setUpdatingUser] = useState(null);
  const [error, setError] = useState("");
  const [pending, startUpdating] = useTransition();
  const { message } = App.useApp();
  function update(member, role) {
    setUpdatingUser(member.id);
    setError("");
    startUpdating(async () => {
      try {
        const result = await onRoleChange({ id: member.id, role });
        if (result.error) setError(result.error);
        else message.success((member.name || member.email) + " 的权限已更新。");
      } catch {
        setError("暂时无法修改权限，请稍后重试。");
      } finally {
        setUpdatingUser(null);
      }
    });
  }
  const columns = [
    {
      title: "成员",
      key: "name",
      render: (_, member) => (
        <span className="table-user">
          <span className="profile-avatar">
            {(member.name || member.email).slice(0, 1).toUpperCase()}
          </span>
          <strong>{member.name || member.email.split("@")[0]}</strong>
          {member.id === currentUserId ? <small>你</small> : null}
        </span>
      ),
    },
    { title: "邮箱", dataIndex: "email" },
    {
      title: "角色与权限",
      key: "role",
      render: (_, member) => (
        <Select
          aria-label={(member.name || member.email) + " 的权限"}
          value={member.role}
          options={roles}
          disabled={pending || member.id === currentUserId}
          loading={updatingUser === member.id}
          onChange={(role) => update(member, role)}
          style={{ minWidth: 150 }}
        />
      ),
    },
    { title: "注册时间", dataIndex: "createdAt", render: joinedLabel },
  ];
  return (
    <>
      {error ? (
        <Alert
          type="error"
          title={error}
          showIcon
          className="station-table-error"
        />
      ) : null}
      <Table
        className="station-members-table"
        rowKey="id"
        columns={columns}
        dataSource={users}
        pagination={false}
        scroll={{ x: 680 }}
        locale={{ emptyText: "暂时没有成员记录。" }}
      />
    </>
  );
}
