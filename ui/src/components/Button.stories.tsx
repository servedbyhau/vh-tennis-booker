import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";
import { Icon } from "./Icon";

const meta = {
  title: "Actions/Button",
  component: Button,
  args: { children: "Chạy thử", variant: "secondary", size: "normal" },
  argTypes: {
    variant: { control: "inline-radio", options: ["primary", "secondary", "danger", "quiet"] },
    size: { control: "inline-radio", options: ["small", "normal", "large"] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { variant: "primary", children: "Lưu" } };
export const Secondary: Story = {};
export const Danger: Story = { args: { variant: "danger", children: "Hủy vé" } };
export const Quiet: Story = { args: { variant: "quiet", children: "Đọc lại" } };
export const Small: Story = { args: { size: "small", children: "Sửa" } };
export const Large: Story = { args: { size: "large", variant: "primary", children: "Đặt ngay" } };
export const WithIcon: Story = {
  args: {
    children: (
      <>
        <Icon name="play" />
        Chạy thử trên Máy 2
      </>
    ),
  },
};
export const Disabled: Story = { args: { isDisabled: true } };
export const Pending: Story = { args: { isPending: true, children: "Đang lưu…" } };
