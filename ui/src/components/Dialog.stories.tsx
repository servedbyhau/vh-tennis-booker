import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

const meta = {
  title: "Overlays/Dialog",
  component: Dialog,
  args: { title: "18:00–19:00 · Tennis S6", onClose: () => {}, children: null },
  render: function Render(args) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button onPress={() => setOpen(true)}>Mở</Button>
        {open && <Dialog {...args} onClose={() => setOpen(false)} />}
      </>
    );
  },
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    meta: "1/4",
    children: <p>Ảnh vé ở đây.</p>,
    footer: (
      <>
        <Button>
          <Icon name="save" />
          Lưu vé
        </Button>
        <Button variant="danger">
          <Icon name="cancel" />
          Hủy vé
        </Button>
      </>
    ),
  },
};

export const Question: Story = {
  args: {
    role: "alertdialog",
    title: "Xóa Anh An?",
    children: <p>Mật khẩu đã lưu cũng mất, không lấy lại được.</p>,
    footer: (
      <>
        <Button autoFocus>Giữ lại</Button>
        <Button variant="danger">Xóa</Button>
      </>
    ),
  },
};

export const Wide: Story = {
  args: { size: "wide", children: <p>Một danh sách dài bên cạnh ảnh.</p> },
};
