import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tab, TabList, TabPanel, Tabs } from "./Tabs";

const meta = {
  title: "Choices/Tabs",
  component: Tabs,
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <Tabs {...args}>
      <TabList aria-label="Vé và khách">
        <Tab id="tickets">Vé</Tab>
        <Tab id="customers">Khách hàng</Tab>
        <Tab id="quota">Hạn mức</Tab>
      </TabList>
      <TabPanel id="tickets">Các vé từ hôm nay.</TabPanel>
      <TabPanel id="customers">Khách và tài khoản của họ.</TabPanel>
      <TabPanel id="quota">Hạn mức tháng này của mỗi tài khoản.</TabPanel>
    </Tabs>
  ),
};

export const SecondChosen: Story = { ...Default, args: { defaultSelectedKey: "customers" } };

export const OneDisabled: Story = { ...Default, args: { disabledKeys: ["quota"] } };
