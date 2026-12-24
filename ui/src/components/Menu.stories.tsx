import type { Meta, StoryObj } from "@storybook/react-vite";
import { Menu } from "./Menu";

const meta = {
  title: "Actions/Menu",
  component: Menu,
  args: {
    label: "Việc khác",
    actions: [
      { label: "Lưu ảnh", icon: "save", href: "#", download: "ve.png" },
      { label: "Sao chép thông tin", icon: "copy", onAction: () => {} },
      { label: "Hủy vé", icon: "cancel", danger: true, onAction: () => {} },
    ],
  },
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithoutDanger: Story = {
  args: { actions: [{ label: "Sao chép thông tin", icon: "copy", onAction: () => {} }] },
};
